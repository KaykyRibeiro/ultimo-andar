import { test, expect } from '@playwright/test';
import { getEvents, getEventsOfType, getState, restartGame, setInput, setPlayerPosition, setupGame, spawnEnemy, step } from './helpers';

const R = 9; // player radius
const EPS = 0.05; // clearance epsilon
const WALL = { minX: 320, minY: 64, maxX: 352, maxY: 128 }; // Parede interna norte (1×2 tiles)

function lineCrossesAabb(ax: number, ay: number, bx: number, by: number, box: typeof WALL): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return t0 <= t1;
  };

  if (!clip(-dx, ax - box.minX)) return false;
  if (!clip(dx, box.maxX - ax)) return false;
  if (!clip(-dy, ay - box.minY)) return false;
  if (!clip(dy, box.maxY - ay)) return false;

  return t1 > 0 && t0 < 1;
}

test.describe('Disparo colado em parede (16 rumos)', () => {
  test.beforeEach(async ({ page }) => {
    await setupGame(page, { manualStepping: true, disableWaves: true });
  });

  test('mirando diretamente na parede encostada: tiro bloqueado na origem, sem projétil, sem consumo de munição', async ({ page }) => {
    // Jogador encostado na parede estrutural esquerda (x 0…32)
    const posX = 32 + R + EPS;
    const posY = 176;
    await setPlayerPosition(page, posX, posY);

    const initialState = await getState(page);
    const initialAmmo = initialState.weapons[0].magazine + initialState.weapons[0].reserve;

    // Dispara mirando para a esquerda (x = 0, y = 176), diretamente contra a parede
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 0, y: posY }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 1);

    const blockedEvents = await getEventsOfType(page, 'shotBlockedByWall');
    const firedEvents = await getEventsOfType(page, 'shotFired');
    const state = await getState(page);

    expect(blockedEvents.length).toBeGreaterThanOrEqual(1);
    expect(firedEvents.length).toBe(0);
    expect(state.projectiles.length).toBe(0);

    const finalAmmo = state.weapons[0].magazine + state.weapons[0].reserve;
    expect(finalAmmo).toBe(initialAmmo);
  });

  test('em 16 rumos encostado na parede interna (oeste e sul): nenhum projétil atravessa e munição é conservada quando bloqueado', async ({ page }) => {
    const sides = [
      { name: 'oeste', pos: { x: WALL.minX - R - EPS, y: 96 } },
      { name: 'sul', pos: { x: 336, y: WALL.maxY + R + EPS } },
    ];

    const failures = await page.evaluate(({ sides, wall }) => {
      const hook = (globalThis as any).__ULTIMO_ANDAR__;
      const errors: string[] = [];

      function lineCrossesBox(ax: number, ay: number, bx: number, by: number): boolean {
        const dx = bx - ax;
        const dy = by - ay;
        let t0 = 0;
        let t1 = 1;
        const clip = (p: number, q: number) => {
          if (p === 0) return q >= 0;
          const r = q / p;
          if (p < 0) {
            if (r > t1) return false;
            if (r > t0) t0 = r;
          } else {
            if (r < t0) return false;
            if (r < t1) t1 = r;
          }
          return t0 <= t1;
        };
        if (!clip(-dx, ax - wall.minX)) return false;
        if (!clip(dx, wall.maxX - ax)) return false;
        if (!clip(-dy, ay - wall.minY)) return false;
        if (!clip(dy, wall.maxY - ay)) return false;
        return t1 > 0 && t0 < 1;
      }

      for (const side of sides) {
        for (let sector = 0; sector < 16; sector++) {
          hook.commands.restart();
          hook.commands.setPlayerPosition(side.pos.x, side.pos.y);

          const rad = (sector * 22.5 * Math.PI) / 180;
          const aimTarget = {
            x: side.pos.x + Math.cos(rad) * 200,
            y: side.pos.y + Math.sin(rad) * 200,
          };

          const stateBefore = hook.getState();
          const ammoBefore = stateBefore.weapons[0].magazine + stateBefore.weapons[0].reserve;
          const eventStartIdx = hook.getEvents().nextIndex;

          hook.commands.setInput({ move: { x: 0, y: 0 }, aim: aimTarget, fire: true });
          hook.commands.step(1);
          hook.commands.setInput({ fire: false });

          const events = hook.getEvents(eventStartIdx).events;
          const firedList = events.filter((e: any) => e.type === 'shotFired');
          const blockedList = events.filter((e: any) => e.type === 'shotBlockedByWall');

          if (firedList.length + blockedList.length < 1) {
            errors.push(`${side.name} rumo ${sector}: nenhum evento de disparo ou bloqueio emitido`);
          }

          const stateAfterShot = hook.getState();
          const ammoAfterShot = stateAfterShot.weapons[0].magazine + stateAfterShot.weapons[0].reserve;
          if (ammoAfterShot !== ammoBefore - firedList.length) {
            errors.push(`${side.name} rumo ${sector}: conservação de munição falhou`);
          }

          let prevPos = new Map<number, { x: number; y: number }>();
          for (const p of stateAfterShot.projectiles) {
            prevPos.set(p.id, { x: side.pos.x, y: side.pos.y });
          }

          for (let i = 0; i < 60; i++) {
            const s = hook.commands.step(1);
            for (const proj of s.projectiles) {
              const prev = prevPos.get(proj.id) ?? { x: proj.x, y: proj.y };
              if (lineCrossesBox(prev.x, prev.y, proj.x, proj.y)) {
                errors.push(`${side.name} rumo ${sector}: projétil ${proj.id} cruzou a parede`);
              }
              prevPos.set(proj.id, { x: proj.x, y: proj.y });
            }
            if (s.projectiles.length === 0 && firedList.length > 0) break;
          }
        }
      }
      return errors;
    }, { sides, wall: WALL });

    expect(failures).toEqual([]);
  });

  test('inimigo atrás da parede não é atingido por tiro colado nem distante', async ({ page }) => {
    // Inimigo posicionado ao leste da parede interna (x = 370, y = 96)
    const enemyId = await spawnEnemy(page, 370, 96, { frozen: true });
    expect(enemyId).not.toBeNull();

    // 1. Jogador colado ao oeste da parede (x = 310.95, y = 96)
    await setPlayerPosition(page, WALL.minX - R - EPS, 96);
    const eventIdx1 = (await getEvents(page)).nextIndex;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 370, y: 96 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 60);

    const hitEvents1 = await getEventsOfType(page, 'enemyDamaged', eventIdx1);
    expect(hitEvents1.length, 'Inimigo não recebe dano de tiro colado na parede').toBe(0);

    // 2. Jogador afastado da parede (x = 280, y = 96)
    await setPlayerPosition(page, 280, 96);
    const eventIdx2 = (await getEvents(page)).nextIndex;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 370, y: 96 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 60);

    const hitEvents2 = await getEventsOfType(page, 'enemyDamaged', eventIdx2);
    expect(hitEvents2.length, 'Inimigo não recebe dano de tiro distante bloqueado pela parede').toBe(0);
  });
});

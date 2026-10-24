import { test, expect } from '@playwright/test';
import { getHudState, getState, setInput, setPlayerPosition, setupGame, step } from './helpers';

test.describe('Movimento e Mira (8 movimentos × 16 rumos)', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
  });

  test('matriz completa: 8 movimentos × 16 rumos de mira atualizam pernas e tronco corretamente', async ({ page }) => {
    const center = { x: 300, y: 176 };

    const movements = [
      { name: 'Leste (D)', move: { x: 1, y: 0 }, expectedLegs: 0 },
      { name: 'Sudeste (S+D)', move: { x: 1, y: 1 }, expectedLegs: 1 },
      { name: 'Sul (S)', move: { x: 0, y: 1 }, expectedLegs: 2 },
      { name: 'Sudoeste (S+A)', move: { x: -1, y: 1 }, expectedLegs: 3 },
      { name: 'Oeste (A)', move: { x: -1, y: 0 }, expectedLegs: 4 },
      { name: 'Noroeste (W+A)', move: { x: -1, y: -1 }, expectedLegs: 5 },
      { name: 'Norte (W)', move: { x: 0, y: -1 }, expectedLegs: 6 },
      { name: 'Nordeste (W+D)', move: { x: 1, y: -1 }, expectedLegs: 7 },
    ];

    const failures = await page.evaluate(({ center, movements }) => {
      const hook = (globalThis as any).__ULTIMO_ANDAR__;
      const errors: string[] = [];

      for (const m of movements) {
        for (let sector = 0; sector < 16; sector++) {
          hook.commands.setPlayerPosition(center.x, center.y);
          const angleDeg = sector * 22.5;
          const rad = (angleDeg * Math.PI) / 180;
          const dist = 5000;
          const cursor = {
            x: center.x + Math.cos(rad) * dist,
            y: center.y + Math.sin(rad) * dist,
          };

          hook.commands.setInput({ move: m.move, aim: cursor, fire: false });
          hook.commands.step(1);

          const state = hook.getState();
          if (state.player.legsDirection !== m.expectedLegs) {
            errors.push(`Pernas para ${m.name} com mira no setor ${sector}: esperado ${m.expectedLegs}, obtido ${state.player.legsDirection}`);
          }
          if (state.player.aimSector !== sector) {
            errors.push(`Setor de mira ${sector} a ${angleDeg}° com ${m.name}: esperado ${sector}, obtido ${state.player.aimSector}`);
          }
          if (Math.abs(state.player.aimAngleDeg - angleDeg) > 0.5) {
            errors.push(`Ângulo contínuo no setor ${sector}: esperado ~${angleDeg}, obtido ${state.player.aimAngleDeg}`);
          }
          if (!state.player.moving) {
            errors.push(`Moving flag falso para ${m.name}`);
          }
        }
      }
      return errors;
    }, { center, movements });

    expect(failures).toEqual([]);
  });

  test('jogador parado alinha rumo das pernas aos 8 rumos mais próximos da mira', async ({ page }) => {
    const center = { x: 300, y: 176 };

    const errors = await page.evaluate(({ center }) => {
      const hook = (globalThis as any).__ULTIMO_ANDAR__;
      const errs: string[] = [];
      hook.commands.setPlayerPosition(center.x, center.y);

      for (let dir = 0; dir < 8; dir++) {
        const angleDeg = dir * 45;
        const rad = (angleDeg * Math.PI) / 180;
        const cursor = {
          x: center.x + Math.cos(rad) * 100,
          y: center.y + Math.sin(rad) * 100,
        };

        hook.commands.setInput({ move: { x: 0, y: 0 }, aim: cursor, fire: false });
        hook.commands.step(1);

        const state = hook.getState();
        if (state.player.legsDirection !== dir) {
          errs.push(`Pernas parado no rumo ${dir} (${angleDeg}°): esperado ${dir}, obtido ${state.player.legsDirection}`);
        }
        if (state.player.aimSector !== dir * 2) {
          errs.push(`Setor parado no rumo ${dir}: esperado ${dir * 2}, obtido ${state.player.aimSector}`);
        }
        if (state.player.moving) {
          errs.push(`Moving flag true parado no rumo ${dir}`);
        }
      }
      return errs;
    }, { center });

    expect(errors).toEqual([]);
  });

  test('raio morto <= 8 u preserva ângulo e setor de mira', async ({ page }) => {
    const center = { x: 300, y: 176 };
    await setPlayerPosition(page, center.x, center.y);

    // Aponta para o setor 8 (Oeste: 180°)
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x - 100, y: center.y }, fire: false });
    await step(page, 1);
    let state = await getState(page);
    expect(state.player.aimSector).toBe(8);
    expect(state.player.aimAngleDeg).toBeCloseTo(180, 1);

    // Agora move cursor para dentro da deadzone (distância 5 <= 8 u dos pés em direção ao Norte)
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x, y: center.y - 5 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(8);
    expect(state.player.aimAngleDeg).toBeCloseTo(180, 1);

    // HUD reflete inDeadZone = true
    const hud = await getHudState(page);
    expect(hud.aim.inDeadZone).toBe(true);

    // Sai da deadzone (distância 15 > 8 u em direção ao Norte: 270°, setor 12)
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x, y: center.y - 15 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(12);
    expect(state.player.aimAngleDeg).toBeCloseTo(270, 1);

    const hudAfter = await getHudState(page);
    expect(hudAfter.aim.inDeadZone).toBe(false);
  });

  test('histerese de 2° retém pose na transição entre setores', async ({ page }) => {
    const center = { x: 300, y: 176 };
    await setPlayerPosition(page, center.x, center.y);

    // Começa apontando para o setor 0 (centro 0°)
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x + 100, y: center.y }, fire: false });
    await step(page, 1);
    let state = await getState(page);
    expect(state.player.aimSector).toBe(0);

    // Setor 0 (centro 0°): meia largura = 11.25°, histerese = 2° -> limite 13.25°
    // 13.25° deve continuar no setor 0
    let rad = (13.25 * Math.PI) / 180;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x + Math.cos(rad) * 100, y: center.y + Math.sin(rad) * 100 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(0);

    // 13.30° ultrapassa o limite -> salta para o setor 1 (centro 22.5°)
    rad = (13.3 * Math.PI) / 180;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x + Math.cos(rad) * 100, y: center.y + Math.sin(rad) * 100 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(1);

    // Retornando do setor 1: centro 22.5° - 11.25° - 2° = 9.25°
    // 9.25° deve reter setor 1
    rad = (9.25 * Math.PI) / 180;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x + Math.cos(rad) * 100, y: center.y + Math.sin(rad) * 100 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(1);

    // 9.20° cai abaixo de 9.25° -> volta ao setor 0
    rad = (9.2 * Math.PI) / 180;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: center.x + Math.cos(rad) * 100, y: center.y + Math.sin(rad) * 100 }, fire: false });
    await step(page, 1);
    state = await getState(page);
    expect(state.player.aimSector).toBe(0);
  });
});

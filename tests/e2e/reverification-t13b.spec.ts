/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { setupGame } from './helpers';

test.describe('T13b — relógios inteiros após T11b', () => {
  test.beforeEach(async ({ page }) => {
    await setupGame(page, { stage: 2, loadout: 'lab', manualStepping: true, disableWaves: true });
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false }));
  });

  test('U39: passo 1500 tem cinco segundos exatos e cinco pontos; pausa congela; depois quatro', async ({ page }, info) => {
    const r = await page.evaluate(async () => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(400, 176);
      const capsule = c.spawnCapsule(500, 100);
      c.step(600);
      const heart = c.spawnHeart(500, 130);
      c.step(899);
      const snapshot = async () => {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const state = h.getState(), hud = h.getHudState();
        const marker = (kind: string, id: number | null) => {
          const element = document.querySelector<HTMLElement>(`[data-hud="expiry-marker"][data-kind="${kind}"][data-item="${id}"]`);
          // A pausa oculta a camada de sobrevivência. O dado permanece congelado
          // no marcador e volta a ser mostrado ao retomar, como na U39 herdada.
          return element?.getAttribute('data-dots') ?? null;
        };
        return {
          tick: state.tick,
          capsuleAge: state.capsules.find(p => p.id === capsule)?.ageSeconds,
          heartAge: state.hearts.find(p => p.id === heart)?.ageSeconds,
          capsuleRemaining: hud.capsules.find(p => p.id === capsule)?.remainingSeconds,
          heartRemaining: hud.hearts.find(p => p.id === heart)?.remainingSeconds,
          capsuleDots: marker('capsule', capsule), heartDots: marker('heart', heart),
        };
      };
      const before = await snapshot();
      c.step(); const exact = await snapshot();
      c.pause(); c.advanceTime(40); const paused = await snapshot();
      c.resume(); c.advanceTime(1); const four = await snapshot();
      return { capsule, heart, before, exact, paused, four };
    });
    expect(r.capsule).not.toBeNull(); expect(r.heart).not.toBeNull();
    expect(r.before.capsuleRemaining).toBe(301 / 60);
    expect(r.before.heartRemaining).toBe(301 / 60);
    expect(r.before.capsuleDots).toBeNull(); expect(r.before.heartDots).toBeNull();
    expect(r.exact).toMatchObject({ capsuleAge: 25, heartAge: 15, capsuleRemaining: 5, heartRemaining: 5, capsuleDots: '5', heartDots: '5' });
    expect(r.exact.tick - r.before.tick).toBe(1);
    expect(r.paused).toEqual(r.exact);
    expect(r.four).toMatchObject({ capsuleRemaining: 4, heartRemaining: 4, capsuleDots: '4', heartDots: '4' });
    await info.attach('limiar-u39-t13b.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
  });

  test('anel de E: todos os limiares k/30, f00–f15 e uma confirmação só no passo 30', async ({ page }, info) => {
    const r = await page.evaluate(async () => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const index = h.getEvents().nextIndex;
      c.setInteractHeld(true); c.step();
      const rows = [];
      for (let k = 0; k <= 30; k++) {
        if (k > 0) c.step();
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const state = h.getState(), ring = document.querySelector<HTMLElement>('[data-hud="hold-ring"]')!;
        rows.push({
          k, progress: state.interaction.holdProgress,
          frame: ring.getAttribute('data-frame'), uiProgress: ring.getAttribute('data-progress'),
          selectedInstance: state.slots[0]?.instanceId,
          replaced: h.getEvents(index).events.filter(e => e.type === 'weaponReplaced').length,
        });
      }
      c.step(90);
      return { rows, replacedAfterHolding: h.getEvents(index).events.filter(e => e.type === 'weaponReplaced').length };
    });
    expect(r.rows).toHaveLength(31);
    for (const row of r.rows) {
      expect(row.frame, `k=${row.k}`).toBe(`f${String(Math.floor(row.k / 2)).padStart(2, '0')}`);
      expect(row.uiProgress, `k=${row.k}`).toBe((row.k / 30).toFixed(3));
      if (row.k < 30) {
        expect(row.progress, `k=${row.k}`).toBe(row.k / 30);
        expect(row.selectedInstance).toBe('lab-w001');
        expect(row.replaced).toBe(0);
      } else {
        expect(row.selectedInstance).toBe('arena-w002'); expect(row.replaced).toBe(1);
      }
    }
    expect(r.replacedAfterHolding).toBe(1);
    await info.attach('31-limiares-e-t13b.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
  });
});

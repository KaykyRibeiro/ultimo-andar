import { test, expect } from '@playwright/test';
import { action, getEvents, getEventsOfType, getState, setDashCharges, setInput, setPlayerPosition, setupGame, step, waitForDashComplete } from './helpers';

test.describe('Dash em mesa / parede / fosso e recarga de cargas', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
  });

  test('cruza a mesa phaseable (x 160…224) quando o destino tem aterrissagem livre', async ({ page }) => {
    // Mesa em x 160…224, y 96…128 (centro y = 112)
    // Partindo de x = 144, y = 112 mirando Leste: alcance 96 chega em x = 240, além da mesa
    await setPlayerPosition(page, 144, 112);
    await setInput(page, { move: { x: 1, y: 0 }, aim: { x: 300, y: 112 }, fire: false });

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'dash');
    await step(page, 1);

    const state = await waitForDashComplete(page);

    const dashEvents = await getEventsOfType(page, 'dashStarted', eventIdx);
    expect(dashEvents).toHaveLength(1);
    expect(dashEvents[0].shortened).toBe(false);

    expect(state.player.x).toBeCloseTo(240, 1);
    expect(state.player.y).toBeCloseTo(112, 1);
    expect(state.player.dashing).toBe(false);
  });

  test('mesa sem saída livre no alcance: para antes da entrada, sem aterrissar dentro', async ({ page }) => {
    // Partindo de x = 128, y = 112 mirando Leste: alcance 96 cairia em x = 224 (borda da mesa sem clearance)
    await setPlayerPosition(page, 128, 112);
    await setInput(page, { move: { x: 1, y: 0 }, aim: { x: 300, y: 112 }, fire: false });

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'dash');
    await step(page, 1);

    const state = await waitForDashComplete(page);

    const dashEvents = await getEventsOfType(page, 'dashStarted', eventIdx);
    expect(dashEvents).toHaveLength(1);
    expect(dashEvents[0].shortened).toBe(true);

    // Para antes da mesa (x < 151, onde colisor de raio 9 toca x = 160)
    expect(state.player.x).toBeLessThan(151);
    expect(state.player.x).toBeGreaterThan(150);
    expect(state.player.dashing).toBe(false);
  });

  test('parede estrutural: para antes da parede mesmo com destino nominal livre do outro lado', async ({ page }) => {
    // Parede interna em x = 320…352, y = 64…128
    // Partindo de x = 280, y = 80 mirando Leste: alcance 96 alcançaria x = 376 (livre do outro lado)
    await setPlayerPosition(page, 280, 80);
    await setInput(page, { move: { x: 1, y: 0 }, aim: { x: 400, y: 80 }, fire: false });

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'dash');
    await step(page, 1);

    const state = await waitForDashComplete(page);

    const dashEvents = await getEventsOfType(page, 'dashStarted', eventIdx);
    expect(dashEvents).toHaveLength(1);
    expect(dashEvents[0].shortened).toBe(true);

    // Para antes de x = 311 (320 - raio 9 - eps 0.05 = 310.95)
    expect(state.player.x).toBeLessThan(311);
    expect(state.player.x).toBeGreaterThan(310);
    expect(state.player.dashing).toBe(false);
  });

  test('fosso (void): para na margem e não cruza', async ({ page }) => {
    // Fosso em x 416…480, y 96…128
    // Partindo de x = 392, y = 112 mirando Leste
    await setPlayerPosition(page, 392, 112);
    await setInput(page, { move: { x: 1, y: 0 }, aim: { x: 500, y: 112 }, fire: false });

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'dash');
    await step(page, 1);

    const state = await waitForDashComplete(page);

    const dashEvents = await getEventsOfType(page, 'dashStarted', eventIdx);
    expect(dashEvents).toHaveLength(1);
    expect(dashEvents[0].shortened).toBe(true);

    // Para antes de x = 407 (416 - 9 - 0.05 = 406.95)
    expect(state.player.x).toBeLessThan(407);
    expect(state.player.x).toBeGreaterThan(406);
    expect(state.player.dashing).toBe(false);
  });

  test('recarga sequencial de cargas: 1.5s por carga e rejeição com 0 cargas', async ({ page }) => {
    test.setTimeout(60000);
    await setPlayerPosition(page, 300, 176);
    await setDashCharges(page, 2);

    // 1º dash
    await setInput(page, { move: { x: 1, y: 0 }, fire: false });
    await action(page, 'dash');
    await step(page, 1);
    let state = await getState(page);
    expect(state.player.dashCharges).toBe(1);

    // Conclui o 1º dash
    await waitForDashComplete(page);

    // 2º dash
    await setInput(page, { move: { x: -1, y: 0 }, fire: false });
    await action(page, 'dash');
    await step(page, 1);
    state = await getState(page);
    expect(state.player.dashCharges).toBe(0);

    // Conclui o 2º dash
    await waitForDashComplete(page);

    // 3º dash sem cargas: deve ser rejeitado
    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'dash');
    await step(page, 1);
    const rejected = await getEventsOfType(page, 'dashRejected', eventIdx);
    expect(rejected).toHaveLength(1);

    // Avança 90 passos (~1.5s a 60Hz): primeira carga recuperada
    const recoverIdx = (await getEvents(page)).nextIndex;
    await step(page, 90);
    state = await getState(page);
    expect(state.player.dashCharges).toBe(1);
    const recovered1 = await getEventsOfType(page, 'dashChargeRecovered', recoverIdx);
    expect(recovered1).toHaveLength(1);

    // Mais 90 passos: segunda carga recuperada
    const recoverIdx2 = (await getEvents(page)).nextIndex;
    await step(page, 90);
    state = await getState(page);
    expect(state.player.dashCharges).toBe(2);
    const recovered2 = await getEventsOfType(page, 'dashChargeRecovered', recoverIdx2);
    expect(recovered2).toHaveLength(1);
  });

  test('janela de invulnerabilidade: 0.12s protegido, restante vulnerável', async ({ page }) => {
    await setPlayerPosition(page, 300, 176);
    await setInput(page, { move: { x: 1, y: 0 }, fire: false });
    await action(page, 'dash');
    await step(page, 1);

    const sStart = await getState(page);
    const startTime = sStart.timeSeconds;
    expect(sStart.player.dashing).toBe(true);
    expect(sStart.player.dashInvulnerable).toBe(true);

    let lastInvulnerable = 0;
    let firstVulnerable = Infinity;

    let s = sStart;
    while (s.player.dashing) {
      const elapsed = s.timeSeconds - startTime;
      if (s.player.dashInvulnerable) {
        lastInvulnerable = elapsed;
      } else {
        firstVulnerable = Math.min(firstVulnerable, elapsed);
      }
      s = await step(page, 1);
    }

    // Janela de invulnerabilidade é 0.12s:
    // O último instante protegido deve ser < 0.12s
    expect(lastInvulnerable).toBeLessThan(0.12);
    // O primeiro instante vulnerável deve ser >= 0.12s
    expect(firstVulnerable).toBeGreaterThanOrEqual(0.12 - 1e-6);
    expect(firstVulnerable).toBeLessThan(0.18);
  });
});

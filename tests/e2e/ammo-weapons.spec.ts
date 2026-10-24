import { test, expect } from '@playwright/test';
import { action, getEvents, getEventsOfType, getState, setInput, setPlayerHealth, setPlayerPosition, setupGame, setWeaponAmmo, step, waitForDashComplete } from './helpers';

test.describe('Consumo e conservação de munição em troca e recarga interrompida', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
    await setPlayerPosition(page, 300, 176);
  });

  test('consumo por disparo: W001, W002 e W003 (6 pellets) consomem exatamente 1 carga por ativação', async ({ page }) => {
    // 1. W001 (Pistola)
    await setWeaponAmmo(page, 0, 10, 20);
    let eventIdx = (await getEvents(page)).nextIndex;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 400, y: 176 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 20);

    let fired = await getEventsOfType(page, 'shotFired', eventIdx);
    expect(fired).toHaveLength(1);
    expect(fired[0].weaponId).toBe('W001');
    expect(fired[0].projectiles).toBe(1);
    let state = await getState(page);
    expect(state.weapons[0].magazine).toBe(9);
    expect(state.weapons[0].reserve).toBe(20);

    // 2. Troca para W002 (Revólver)
    await action(page, 'weapon-2');
    await step(page, 1);
    await setWeaponAmmo(page, 1, 6, 12);
    eventIdx = (await getEvents(page)).nextIndex;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 400, y: 176 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 50);

    fired = await getEventsOfType(page, 'shotFired', eventIdx);
    expect(fired).toHaveLength(1);
    expect(fired[0].weaponId).toBe('W002');
    expect(fired[0].projectiles).toBe(1);
    state = await getState(page);
    expect(state.weapons[1].magazine).toBe(5);
    expect(state.weapons[1].reserve).toBe(12);

    // 3. Troca para W003 (Escopeta)
    await action(page, 'weapon-3');
    await step(page, 1);
    await setWeaponAmmo(page, 2, 6, 18);
    eventIdx = (await getEvents(page)).nextIndex;
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 400, y: 176 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });
    await step(page, 60);

    fired = await getEventsOfType(page, 'shotFired', eventIdx);
    expect(fired).toHaveLength(1);
    expect(fired[0].weaponId).toBe('W003');
    expect(fired[0].projectiles).toBe(6); // 6 pellets
    state = await getState(page);
    expect(state.weapons[2].magazine).toBe(5); // apenas 1 carga consumida!
    expect(state.weapons[2].reserve).toBe(18);
  });

  test('conservação de munição em troca entre os 3 espaços (1, 2, 3 e ciclo)', async ({ page }) => {
    await setWeaponAmmo(page, 0, 7, 33);
    await setWeaponAmmo(page, 1, 4, 18);
    await setWeaponAmmo(page, 2, 2, 9);

    // Começa na arma 0 (W001)
    let state = await getState(page);
    expect(state.player.activeWeaponSlot).toBe(0);

    // Troca para espaço 1
    const idx1 = (await getEvents(page)).nextIndex;
    await action(page, 'weapon-2');
    await step(page, 1);
    const sw1 = await getEventsOfType(page, 'weaponSwitched', idx1);
    expect(sw1).toHaveLength(1);
    expect(sw1[0]).toMatchObject({ from: 0, to: 1, weaponId: 'W002' });

    state = await getState(page);
    expect(state.player.activeWeaponSlot).toBe(1);
    expect(state.weapons[0].magazine).toBe(7);
    expect(state.weapons[0].reserve).toBe(33);
    expect(state.weapons[1].magazine).toBe(4);
    expect(state.weapons[1].reserve).toBe(18);

    // Troca para espaço 2
    const idx2 = (await getEvents(page)).nextIndex;
    await action(page, 'weapon-3');
    await step(page, 1);
    const sw2 = await getEventsOfType(page, 'weaponSwitched', idx2);
    expect(sw2).toHaveLength(1);
    expect(sw2[0]).toMatchObject({ from: 1, to: 2, weaponId: 'W003' });

    state = await getState(page);
    expect(state.player.activeWeaponSlot).toBe(2);
    expect(state.weapons[2].magazine).toBe(2);
    expect(state.weapons[2].reserve).toBe(9);

    // Ciclo para a próxima arma (2 -> 0)
    const idx3 = (await getEvents(page)).nextIndex;
    await action(page, 'weapon-next');
    await step(page, 1);
    const sw3 = await getEventsOfType(page, 'weaponSwitched', idx3);
    expect(sw3).toHaveLength(1);
    expect(sw3[0]).toMatchObject({ from: 2, to: 0, weaponId: 'W001' });

    state = await getState(page);
    expect(state.player.activeWeaponSlot).toBe(0);
    expect(state.weapons[0].magazine).toBe(7);
    expect(state.weapons[0].reserve).toBe(33);
  });

  test('recarga concluída: transfere atômica e exatamente min(capacidade - carregador, reserva)', async ({ page }) => {
    // W001: capacidade 12, configuramos com 3 no carregador e 7 na reserva
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 3, 7);

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 1);

    const started = await getEventsOfType(page, 'reloadStarted', eventIdx);
    expect(started).toHaveLength(1);

    // Recarga da W001 é 1.1s = 66 passos de duração
    // Após iniciar no passo 1, 64 passos adicionais ainda não completam
    await step(page, 64);
    let state = await getState(page);
    expect(state.weapons[0].magazine).toBe(3);
    expect(state.weapons[0].reserve).toBe(7);

    // Próximos 2 passos (total 67 passos): conclusão atômica
    await step(page, 2);
    const completed = await getEventsOfType(page, 'reloadCompleted', eventIdx);
    expect(completed).toHaveLength(1);
    expect(completed[0].transferred).toBe(7);

    state = await getState(page);
    expect(state.weapons[0].magazine).toBe(10); // 3 + 7 = 10
    expect(state.weapons[0].reserve).toBe(0);
  });

  test('recarga interrompida por troca de arma não cria munição e conserva números', async ({ page }) => {
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 3, 7);

    const eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 1);

    // Avança 30 passos (meio da recarga)
    await step(page, 30);

    // Interrompe trocando para W002
    await action(page, 'weapon-2');
    await step(page, 1);

    const cancelled = await getEventsOfType(page, 'reloadCancelled', eventIdx);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].reason).toBe('weapon-switch');

    let state = await getState(page);
    expect(state.weapons[0].magazine).toBe(3);
    expect(state.weapons[0].reserve).toBe(7);

    // Troca de volta para W001 e aguarda tempo suficiente: recarga não completa sozinha
    await action(page, 'weapon-1');
    await step(page, 80);

    state = await getState(page);
    expect(state.weapons[0].magazine).toBe(3);
    expect(state.weapons[0].reserve).toBe(7);
  });

  test('recarga interrompida por dash ou cura conserva números', async ({ page }) => {
    // 1. Interrupção por Dash
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 4, 10);

    let eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 20);

    await action(page, 'dash');
    await step(page, 1);

    let cancelled = await getEventsOfType(page, 'reloadCancelled', eventIdx);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].reason).toBe('dash');

    await waitForDashComplete(page);
    await step(page, 60);

    let state = await getState(page);
    expect(state.weapons[0].magazine).toBe(4);
    expect(state.weapons[0].reserve).toBe(10);

    // 2. Interrupção por Cura (Q)
    await setPlayerHealth(page, 50);
    eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 20);

    await action(page, 'heal');
    await step(page, 1);

    cancelled = await getEventsOfType(page, 'reloadCancelled', eventIdx);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].reason).toBe('heal-start');

    await step(page, 60);

    state = await getState(page);
    expect(state.weapons[0].magazine).toBe(4);
    expect(state.weapons[0].reserve).toBe(10);
  });

  test('recarga rejeitada com carregador cheio ou reserva zerada', async ({ page }) => {
    // Carregador cheio (12/12)
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 12, 50);

    let eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 1);

    let rejected = await getEventsOfType(page, 'reloadRejected', eventIdx);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBe('full');

    // Reserva zerada (5/0)
    await setWeaponAmmo(page, 0, 5, 0);
    eventIdx = (await getEvents(page)).nextIndex;
    await action(page, 'reload');
    await step(page, 1);

    rejected = await getEventsOfType(page, 'reloadRejected', eventIdx);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBe('noReserve');
  });
});

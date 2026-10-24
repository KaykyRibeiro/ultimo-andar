import { test, expect } from '@playwright/test';
import { action, getEvents, getEventsOfType, getState, killEnemy, setInput, setPlayerPosition, setupGame, setWeaponAmmo, spawnCapsule, spawnEnemy, step } from './helpers';

test.describe('Cápsulas e Loot: 1 cápsula por morte, coleta e expiração', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
  });

  test('cada E001 morto gera exatamente 1 cápsula física no local de sua morte', async ({ page }) => {
    await setPlayerPosition(page, 100, 176);

    const enemyId = await spawnEnemy(page, 200, 176, { frozen: true });
    expect(enemyId).not.toBeNull();

    const eventIdx = (await getEvents(page)).nextIndex;
    const killed = await killEnemy(page, enemyId!);
    expect(killed).toBe(true);

    const spawnEvents = await getEventsOfType(page, 'capsuleSpawned', eventIdx);
    expect(spawnEvents).toHaveLength(1);
    expect(spawnEvents[0].enemyId).toBe(enemyId);
    expect(spawnEvents[0].x).toBe(200);
    expect(spawnEvents[0].y).toBe(176);

    const state = await getState(page);
    expect(state.capsules).toHaveLength(1);
    expect(state.capsules[0].x).toBe(200);
    expect(state.capsules[0].y).toBe(176);
  });

  test('eliminação com W003 (múltiplos pellets) não duplica cápsulas', async ({ page }) => {
    await setPlayerPosition(page, 200, 176);
    // Troca para W003 (6 pellets)
    await action(page, 'weapon-3');
    await step(page, 1);

    // E001 tem 20 de vida, 3 pellets de 9 já matam; todos os 6 pellets podem acertar
    const enemyId = await spawnEnemy(page, 250, 176, { health: 20, frozen: true });
    expect(enemyId).not.toBeNull();

    const eventIdx = (await getEvents(page)).nextIndex;
    // Dispara em direção ao inimigo
    await setInput(page, { move: { x: 0, y: 0 }, aim: { x: 250, y: 176 }, fire: true });
    await step(page, 1);
    await setInput(page, { fire: false });

    // Avança projéteis até atingirem o inimigo
    await step(page, 30);

    const enemyDied = await getEventsOfType(page, 'enemyDied', eventIdx);
    expect(enemyDied).toHaveLength(1);

    const capsuleSpawned = await getEventsOfType(page, 'capsuleSpawned', eventIdx);
    expect(capsuleSpawned).toHaveLength(1); // Exatamente 1 cápsula!

    const state = await getState(page);
    expect(state.capsules.filter((c) => c.id === capsuleSpawned[0].capsuleId)).toHaveLength(1);
  });

  test('coleta de cápsula: adiciona 1 carga à reserva da arma ativa se houver espaço', async ({ page }) => {
    // Jogador em (200, 176), arma 0 com 5/20 (capacidade de reserva 120)
    await setPlayerPosition(page, 200, 176);
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 5, 20);

    // Spawna cápsula a 15 u de distância (alcance de coleta é 20 u)
    const capId = await spawnCapsule(page, 215, 176);
    expect(capId).not.toBeNull();

    const eventIdx = (await getEvents(page)).nextIndex;
    // Passo de simulação para processar a coleta
    await step(page, 1);

    const collected = await getEventsOfType(page, 'capsuleCollected', eventIdx);
    expect(collected).toHaveLength(1);
    expect(collected[0].capsuleId).toBe(capId);
    expect(collected[0].slot).toBe(0);
    expect(collected[0].reserve).toBe(21); // 20 + 1 = 21

    const state = await getState(page);
    expect(state.weapons[0].reserve).toBe(21);
    expect(state.capsules.filter((c) => c.id === capId)).toHaveLength(0);
  });

  test('reserva cheia: cápsula permanece no chão, não abastece carregador e emite rejeição', async ({ page }) => {
    // W001 com carregador incompleto (5/12), mas reserva no máximo (120/120)
    await setPlayerPosition(page, 200, 176);
    await action(page, 'weapon-1');
    await step(page, 1);
    await setWeaponAmmo(page, 0, 5, 120);

    // Spawna cápsula dentro do alcance de coleta (distância 10 u)
    const capId = await spawnCapsule(page, 210, 176);
    expect(capId).not.toBeNull();

    const eventIdx = (await getEvents(page)).nextIndex;
    await step(page, 5);

    // Cápsula rejeitada por reserva cheia
    const rejected = await getEventsOfType(page, 'capsuleRejectedReserveFull', eventIdx);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].capsuleId).toBe(capId);

    // Não houve coleta
    const collected = await getEventsOfType(page, 'capsuleCollected', eventIdx);
    expect(collected).toHaveLength(0);

    // Munição não mudou (nem carregador, nem reserva)
    const state = await getState(page);
    expect(state.weapons[0].magazine).toBe(5);
    expect(state.weapons[0].reserve).toBe(120);

    // Cápsula permanece ativa no chão
    expect(state.capsules.filter((c) => c.id === capId)).toHaveLength(1);
  });

  test('expiração de cápsula: desaparece após 30s de combate ativo', async ({ page }) => {
    // Jogador longe da cápsula (fora do raio de coleta de 20 u)
    await setPlayerPosition(page, 100, 176);

    const capId = await spawnCapsule(page, 300, 176);
    expect(capId).not.toBeNull();

    const eventIdx = (await getEvents(page)).nextIndex;

    // 29 segundos (29 * 60 = 1740 passos): cápsula ainda existe
    await step(page, 1740);
    let state = await getState(page);
    expect(state.capsules.filter((c) => c.id === capId)).toHaveLength(1);

    // Mais 65 passos (ultrapassa 30s = 1800 passos): expira
    await step(page, 65);
    const expired = await getEventsOfType(page, 'capsuleExpired', eventIdx);
    expect(expired).toHaveLength(1);
    expect(expired[0].capsuleId).toBe(capId);

    state = await getState(page);
    expect(state.capsules.filter((c) => c.id === capId)).toHaveLength(0);
  });
});

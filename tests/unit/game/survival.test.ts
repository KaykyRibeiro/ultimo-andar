import { describe, expect, it } from 'vitest';
import { GameController } from '../../../src/game/controller';
import type { Simulation } from '../../../src/game/core/simulation';
import { ofType, recordEvents, steps, stepsFor, survivalCfg, survivalSim } from './helpers';

const SPAWN = { x: 112, y: 176 };
const HOLD_STEPS = stepsFor(survivalCfg.survival.interaction.confirmHoldSeconds);

/** Desce E (borda + nível) e avança um passo. */
function pressE(sim: Simulation): void {
  sim.input.interact = true;
  sim.queueAction('interact');
  sim.step();
}

function releaseE(sim: Simulation): void {
  sim.input.interact = false;
  sim.step();
}

function ground(sim: Simulation, instanceId: string) {
  return sim.snapshot().groundWeapons.find((g) => g.instanceId === instanceId);
}

describe('início da Etapa 2', () => {
  it('normal: só start-w001 12/48 no espaço 0; W002 2/5 e W003 1/4 no chão; três caixas; 72 cargas', () => {
    const sim = survivalSim();
    const s = sim.snapshot();
    expect(s.stage).toBe(2);
    expect(s.loadout).toBe('normal');
    expect(s.slots.map((w) => w && [w.instanceId, w.id, w.magazine, w.reserve])).toEqual([['start-w001', 'W001', 12, 48], null, null]);
    expect(s.weapons).toHaveLength(1);
    expect(s.player.activeWeaponSlot).toBe(0);
    expect(s.groundWeapons.map((g) => [g.pickupId, g.instanceId, g.id, g.magazine, g.reserve, g.x, g.y])).toEqual([
      ['ground-w002', 'arena-w002', 'W002', 2, 5, 144, 176],
      ['ground-w003', 'arena-w003', 'W003', 1, 4, 240, 176],
    ]);
    expect(s.crates.map((c) => [c.instanceId, c.x, c.y, c.opened])).toEqual([
      ['supply-01', 80, 80, false],
      ['supply-02', 560, 176, false],
      ['supply-03', 400, 272, false],
    ]);
    expect(s.slots[0]).toMatchObject({ family: 'pistola', element: 'fisico', rarity: 'comum', upgradeLevel: 0, affixes: [] });
    expect(sim.totalCharges()).toBe(72);
  });

  it('laboratório preservado como fixture explícita: três armas 12/48, 6/18, 6/13 e as duas armas do chão', () => {
    const s = survivalSim({ lab: true }).snapshot();
    expect(s.loadout).toBe('lab');
    expect(s.slots.map((w) => w && [w.instanceId, w.magazine, w.reserve])).toEqual([
      ['lab-w001', 12, 48],
      ['lab-w002', 6, 18],
      ['lab-w003', 6, 13],
    ]);
    expect(s.groundWeapons.map((g) => g.instanceId)).toEqual(['arena-w002', 'arena-w003']);
  });
});

describe('recolher, comparar e trocar com E', () => {
  it('espaço livre: uma pressão recolhe para o menor espaço vazio, equipa e preserva ID e munição parcial', () => {
    const sim = survivalSim();
    const events = recordEvents(sim);
    expect(sim.snapshot().interaction.target).toMatchObject({ kind: 'weapon', id: 'arena-w002', distance: 32 });
    sim.queueAction('interact');
    sim.step();
    const s = sim.snapshot();
    expect(s.slots.map((w) => w?.instanceId ?? null)).toEqual(['start-w001', 'arena-w002', null]);
    expect(s.player.activeWeaponSlot).toBe(1);
    expect(s.slots[1]).toMatchObject({ magazine: 2, reserve: 5 });
    expect(s.slots[0]).toMatchObject({ magazine: 12, reserve: 48 });
    expect(ground(sim, 'arena-w002')).toBeUndefined();
    expect(ofType(events, 'weaponPickedUp')).toEqual([expect.objectContaining({ slot: 1, instanceId: 'arena-w002', definitionId: 'W002', pickupId: 'ground-w002' })]);
    expect(sim.totalCharges()).toBe(72);
  });

  it('quarta arma: abre comparação viva; antes de 0,5 s não troca; em 0,5 s troca uma vez e preserva munição das duas', () => {
    const sim = survivalSim({ lab: true });
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 7, 31);
    pressE(sim);
    expect(ofType(events, 'comparisonOpened')).toEqual([expect.objectContaining({ pickupId: 'ground-w002', slot: 0, instanceId: 'arena-w002' })]);
    const opened = sim.time;
    steps(sim, HOLD_STEPS - 1);
    expect(ofType(events, 'weaponReplaced')).toHaveLength(0);
    expect(sim.snapshot().interaction.holdProgress).toBeLessThan(1);
    sim.step();
    expect(sim.time - opened).toBeCloseTo(0.5, 9);
    const replaced = ofType(events, 'weaponReplaced');
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).toMatchObject({ slot: 0, pickedInstanceId: 'arena-w002', droppedInstanceId: 'lab-w001', position: { x: 144, y: 176 } });
    const s = sim.snapshot();
    expect(s.slots[0]).toMatchObject({ instanceId: 'arena-w002', magazine: 2, reserve: 5, active: true });
    expect(ground(sim, 'lab-w001')).toMatchObject({ magazine: 7, reserve: 31, x: 144, y: 176 });
    // E continua segurado: nenhuma segunda troca, mesmo com a arma largada ao alcance.
    steps(sim, 120);
    expect(ofType(events, 'weaponReplaced')).toHaveLength(1);
    expect(sim.snapshot().interaction.comparison).toBeNull();
    expect(sim.snapshot().interaction.requiresRelease).toBe(true);
  });

  it('repegar a arma largada não restaura munição nem reaplica aquisição; cadência preservada', () => {
    const sim = survivalSim({ lab: true, waves: false });
    sim.setWeaponAmmo(0, 3, 7);
    sim.setAim(SPAWN.x + 200, SPAWN.y - 25);
    sim.input.fire = true;
    sim.step();
    sim.input.fire = false;
    const readyAt = sim.weaponRecord('lab-w001')?.readyAt;
    expect(sim.weaponRecord('lab-w001')?.magazine).toBe(2);
    pressE(sim);
    steps(sim, HOLD_STEPS);
    expect(ground(sim, 'lab-w001')).toMatchObject({ magazine: 2, reserve: 7, nextActivationAt: readyAt });
    releaseE(sim);
    pressE(sim);
    steps(sim, HOLD_STEPS);
    const s = sim.snapshot();
    expect(s.slots[0]).toMatchObject({ instanceId: 'lab-w001', magazine: 2, reserve: 7, nextActivationAt: readyAt });
    expect(ground(sim, 'arena-w002')).toMatchObject({ magazine: 2, reserve: 5 });
  });

  it('soltar antes de 0,5 s zera o progresso e mantém o painel; nova pressão conta do zero', () => {
    const sim = survivalSim({ lab: true });
    const events = recordEvents(sim);
    pressE(sim);
    steps(sim, 10);
    releaseE(sim);
    const released = ofType(events, 'interactionHoldReleased')[0];
    expect(released?.progress).toBeCloseTo(11 / HOLD_STEPS, 6);
    expect(sim.snapshot().interaction.comparison).not.toBeNull();
    expect(sim.snapshot().interaction.holdProgress).toBe(0);
    pressE(sim);
    expect(ofType(events, 'interactionHoldStarted')).toHaveLength(2);
    steps(sim, HOLD_STEPS - 1);
    expect(ofType(events, 'weaponReplaced')).toHaveLength(0);
    sim.step();
    expect(ofType(events, 'weaponReplaced')).toHaveLength(1);
  });

  it('pausa, troca de espaço e sair do alcance cancelam; E segurado na volta não restaura o hold', () => {
    const sim = survivalSim({ lab: true });
    const events = recordEvents(sim);
    pressE(sim);
    steps(sim, 10);
    sim.setPaused(true);
    sim.setPaused(false);
    expect(ofType(events, 'comparisonCancelled').map((e) => e.reason)).toEqual(['pause']);
    steps(sim, 60);
    expect(ofType(events, 'weaponReplaced')).toHaveLength(0);
    expect(sim.snapshot().interaction.comparison).toBeNull();
    releaseE(sim);
    pressE(sim);
    sim.queueAction('weapon-2');
    sim.step();
    expect(ofType(events, 'comparisonCancelled').map((e) => e.reason)).toEqual(['pause', 'active-slot-change']);
    releaseE(sim);
    pressE(sim);
    sim.setPlayerPosition(SPAWN.x - 20, SPAWN.y);
    sim.step();
    expect(ofType(events, 'comparisonCancelled').map((e) => e.reason)).toEqual(['pause', 'active-slot-change', 'out-of-range']);
    expect(ofType(events, 'weaponReplaced')).toHaveLength(0);
  });

  it('E durante dash e durante Q é rejeitado sem fila e sem interromper a cura', () => {
    const sim = survivalSim();
    const events = recordEvents(sim);
    // Dash e E no mesmo passo: a ação prioritária vence e E é rejeitado sem fila.
    sim.queueAction('dash');
    pressE(sim);
    expect(ofType(events, 'interactionRejected').map((e) => e.reason)).toEqual(['dash']);
    steps(sim, 30);
    expect(ofType(events, 'weaponPickedUp')).toHaveLength(0);
    releaseE(sim);
    sim.setPlayerPosition(SPAWN.x, SPAWN.y);

    sim.setPlayerHealth(50);
    sim.queueAction('heal');
    sim.step();
    pressE(sim);
    expect(ofType(events, 'interactionRejected').map((e) => e.reason)).toEqual(['dash', 'heal']);
    expect(sim.player.healing).toBe(true);
    steps(sim, stepsFor(survivalCfg.player.healing.useSeconds));
    expect(ofType(events, 'healCompleted')).toHaveLength(1);
    expect(ofType(events, 'weaponPickedUp')).toHaveLength(0);
  });

  it('comparar durante a recarga não a cancela; o commit cancela sem transferência parcial', () => {
    const sim = survivalSim({ lab: true });
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 3, 30);
    sim.queueAction('reload');
    sim.step();
    pressE(sim);
    expect(sim.weaponRecord('lab-w001')?.reload).toBe('reloading');
    steps(sim, HOLD_STEPS);
    expect(ofType(events, 'reloadCancelled').map((e) => e.reason)).toEqual(['weapon-transfer']);
    expect(ofType(events, 'reloadCompleted')).toHaveLength(0);
    expect(ground(sim, 'lab-w001')).toMatchObject({ magazine: 3, reserve: 30 });
  });

  it('alvo único: distância crescente; empate exato prefere arma; caixa mais perto vence arma distante', () => {
    const sim = survivalSim({ waves: false });
    sim.setPlayerPosition(400, 176);
    sim.spawnTestCrate(420, 176, { instanceId: 'c-a' });
    sim.spawnTestWeapon(380, 176, { definitionId: 'W003', instanceId: 'w-z' });
    expect(sim.snapshot().interaction.target).toMatchObject({ kind: 'weapon', id: 'w-z' });
    sim.spawnTestCrate(400, 186, { instanceId: 'c-b' });
    expect(sim.snapshot().interaction.target).toMatchObject({ kind: 'crate', id: 'c-b' });
  });

  it('instância externa inválida é rejeitada sem normalizar a munição; ID repetido também', () => {
    const sim = survivalSim();
    expect(sim.spawnTestWeapon(400, 176, { definitionId: 'W002', magazine: 7, reserve: 0 })).toBeNull();
    expect(sim.spawnTestWeapon(400, 176, { definitionId: 'W002', magazine: 1.5, reserve: 0 })).toBeNull();
    expect(sim.spawnTestWeapon(400, 176, { definitionId: 'W002', instanceId: 'arena-w002' })).toBeNull();
    const id = sim.spawnTestWeapon(400, 176, { definitionId: 'W002', magazine: 0, reserve: 0, affixes: [{ opaco: 1 }] });
    expect(ground(sim, id ?? '')).toMatchObject({ magazine: 0, reserve: 0, affixes: [{ opaco: 1 }] });
  });
});

describe('seleção e munição', () => {
  it('selecionar espaço vazio não muda a ativa nem cria arma; rolagem com uma arma mantém a seleção', () => {
    const sim = survivalSim();
    const events = recordEvents(sim);
    sim.queueAction('weapon-2');
    sim.queueAction('weapon-3');
    sim.queueAction('weapon-next');
    sim.step();
    expect(ofType(events, 'emptySlotSelected').map((e) => e.slot)).toEqual([1, 2]);
    expect(sim.activeSlot).toBe(0);
    expect(sim.snapshot().slots.filter(Boolean)).toHaveLength(1);
    expect(sim.totalCharges()).toBe(72);
  });

  it('selecionar arma vazia (0/0) não concede carga', () => {
    const sim = survivalSim({ lab: true });
    const events = recordEvents(sim);
    sim.setWeaponAmmo(1, 0, 0);
    const before = sim.totalCharges();
    sim.queueAction('weapon-2');
    sim.step();
    sim.queueAction('reload');
    sim.input.fire = true;
    steps(sim, 30);
    sim.input.fire = false;
    expect(sim.activeSlot).toBe(1);
    expect(sim.snapshot().slots[1]).toMatchObject({ magazine: 0, reserve: 0 });
    expect(ofType(events, 'reloadRejected')[0]?.reason).toBe('noReserve');
    expect(ofType(events, 'shotRejected')[0]?.reason).toBe('empty');
    expect(sim.totalCharges()).toBe(before);
  });

  it('cápsula com reserva cheia fica no chão; ao trocar para arma com espaço, entra na reserva nova no passo seguinte', () => {
    const sim = survivalSim({ lab: true, waves: false });
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 0, survivalCfg.weapons.W001.reserveCapacity);
    const cap = sim.spawnTestCapsule(SPAWN.x, SPAWN.y + 10);
    steps(sim, 30);
    expect(sim.snapshot().capsules.map((c) => c.id)).toEqual([cap]);
    expect(sim.snapshot().slots[0]).toMatchObject({ magazine: 0 });
    expect(ofType(events, 'capsuleRejectedReserveFull')).toHaveLength(1);
    sim.queueAction('weapon-2');
    sim.step();
    expect(sim.snapshot().capsules).toHaveLength(0);
    expect(sim.snapshot().slots[1]).toMatchObject({ magazine: 6, reserve: 19 });
  });
});

describe('caixas de suprimento', () => {
  it('abre uma vez com uma pressão e espalha 6 cápsulas físicas; coleta só a partir do passo seguinte; repetir não gera lote', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.setPlayerPosition(80, 100);
    expect(sim.snapshot().interaction.target).toMatchObject({ kind: 'crate', id: 'supply-01' });
    const reserve0 = sim.activeWeapon.reserve;
    pressE(sim);
    const opened = ofType(events, 'crateOpened');
    expect(opened).toHaveLength(1);
    expect(opened[0]?.capsuleKeys).toEqual([0, 1, 2, 3, 4, 5].map((i) => `supply-01:${i}`));
    expect(ofType(events, 'capsuleCollected')).toHaveLength(0);
    expect(sim.activeWeapon.reserve).toBe(reserve0);
    const s = sim.snapshot();
    expect(s.capsules).toHaveLength(6);
    expect(s.crates[0]).toMatchObject({ opened: true, capsuleIds: opened[0]?.capsuleIds });
    for (const c of s.capsules) {
      expect(c.source).toBe('crate');
      expect(c.collectableFromTick).toBe(s.tick + 1);
    }
    // Ângulos 0°…300° a raio 24 (pontos livres nesta caixa).
    expect(s.capsules[0]).toMatchObject({ x: 104, y: 80 });
    expect(Math.hypot((s.capsules[3]?.x ?? 0) - 80, (s.capsules[3]?.y ?? 0) - 80)).toBeCloseTo(24, 9);
    releaseE(sim);
    expect(ofType(events, 'capsuleCollected').length).toBeGreaterThan(0);
    pressE(sim);
    releaseE(sim);
    pressE(sim);
    expect(ofType(events, 'crateOpened')).toHaveLength(1);
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(6);
  });

  it('ponto de espalhamento em sólido vai ao ponto livre mais próximo da mesma componente, sem perda', () => {
    const sim = survivalSim({ waves: false });
    // Colada no armário (phaseable, x 160–224, y 192–256): o ponto a 0° cai dentro dele.
    sim.spawnTestCrate(150, 230, { instanceId: 'beira' });
    sim.setPlayerPosition(130, 230);
    pressE(sim);
    const caps = sim.snapshot().capsules;
    expect(caps).toHaveLength(6);
    for (const c of caps) {
      const inside = c.x > 160 && c.x < 224 && c.y > 192 && c.y < 256;
      expect(inside).toBe(false);
    }
  });
});

describe('coração', () => {
  it('com vida cheia fica no chão; ferida coleta uma vez e cura até 10 sem passar do máximo', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    const heart = sim.spawnTestHeart(SPAWN.x, SPAWN.y + 10);
    steps(sim, 10);
    expect(sim.snapshot().hearts.map((h) => h.id)).toEqual([heart]);
    expect(ofType(events, 'heartRejectedFullHealth')).toHaveLength(1);
    sim.setPlayerHealth(95);
    sim.step();
    expect(sim.player.health).toBe(100);
    expect(ofType(events, 'heartCollected')).toEqual([expect.objectContaining({ heartId: heart, healed: 5, health: 100 })]);
    expect(sim.snapshot().hearts).toHaveLength(0);
    sim.setPlayerHealth(50);
    sim.spawnTestHeart(SPAWN.x, SPAWN.y + 10);
    sim.step();
    expect(sim.player.health).toBe(60);
    expect(sim.player.flasks).toBe(survivalCfg.player.healing.initialFlasks);
  });

  it('rolagem < 0,04 gera coração; >= 0,04 não; a cápsula sempre ocorre; morte duplicada não rerrola', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.setNextHeartRolls([0.0399, 0.04, 0.5]);
    for (let i = 0; i < 3; i++) {
      const id = sim.spawnTestEnemy(500, 100, { frozen: true });
      sim.killTestEnemy(id ?? -1);
      sim.killTestEnemy(id ?? -1);
    }
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(3);
    expect(ofType(events, 'heartSpawned')).toHaveLength(1);
    expect(ofType(events, 'heartSpawned')[0]?.enemyId).toBe(ofType(events, 'capsuleSpawned')[0]?.enemyId);
  });

  it('coração que completa a vida durante Q faz o frasco cancelar sem consumo', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.setPlayerHealth(92);
    sim.queueAction('heal');
    sim.step();
    sim.spawnTestHeart(SPAWN.x, SPAWN.y + 10);
    steps(sim, stepsFor(survivalCfg.player.healing.useSeconds));
    expect(sim.player.health).toBe(100);
    expect(ofType(events, 'healInterrupted').map((e) => e.reason)).toEqual(['fullHealth']);
    expect(sim.player.flasks).toBe(survivalCfg.player.healing.initialFlasks);
  });
});

describe('expiração por tempo de combate ativo', () => {
  it('cápsula expira em 30 s e coração em 20 s; empate exato vence a coleta', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.spawnTestCapsule(500, 100);
    sim.spawnTestHeart(500, 110);
    steps(sim, stepsFor(20) - 1);
    expect(ofType(events, 'heartExpired')).toHaveLength(0);
    sim.step();
    expect(ofType(events, 'heartExpired')).toHaveLength(1);
    steps(sim, stepsFor(10) - 1);
    expect(ofType(events, 'capsuleExpired')).toHaveLength(0);
    // No passo exato dos 30 s, P07 chega ao alcance: a expiração vence.
    sim.setPlayerPosition(500, 110);
    sim.step();
    expect(ofType(events, 'capsuleExpired')).toHaveLength(1);
    expect(ofType(events, 'capsuleCollected')).toHaveLength(0);
  });

  it('pausa e morte não avançam a idade', () => {
    const sim = survivalSim({ waves: false });
    sim.spawnTestCapsule(500, 100);
    sim.spawnTestHeart(500, 110);
    steps(sim, 60);
    const age = () => sim.snapshot().capsules.map((c) => c.ageSeconds).concat(sim.snapshot().hearts.map((h) => h.ageSeconds));
    const before = age();
    sim.setPaused(true);
    steps(sim, 60 * 40);
    expect(age()).toEqual(before);
    sim.setPaused(false);
    sim.setPlayerHealth(0);
    steps(sim, 60 * 40);
    expect(age()).toEqual(before);
    expect(sim.snapshot().capsules).toHaveLength(1);
    expect(sim.snapshot().hearts).toHaveLength(1);
  });

  it('LOOT congela cápsulas e corações; interação continua permitida', () => {
    const sim = survivalSim({ waves: true });
    sim.playerInvulnerable = true;
    // Só a 12ª morte (a última) gera coração, para ele não expirar antes do LOOT.
    sim.setNextHeartRolls([...Array.from({ length: 11 }, () => 1), 0]);
    for (let i = 0; i < 60 * 60 && sim.waves.phase !== 'loot'; i++) {
      sim.step();
      for (const e of sim.enemies) if (e.active && e.state !== 'SPAWN_WARNING') sim.killTestEnemy(e.id);
    }
    expect(sim.waves.phase).toBe('loot');
    sim.setPlayerPosition(SPAWN.x, SPAWN.y);
    const before = sim.snapshot();
    expect(before.hearts.length).toBeGreaterThan(0);
    steps(sim, 60 * 40);
    const after = sim.snapshot();
    expect(after.capsules.map((c) => [c.id, c.ageSeconds])).toEqual(before.capsules.map((c) => [c.id, c.ageSeconds]));
    expect(after.hearts.map((h) => [h.id, h.ageSeconds])).toEqual(before.hearts.map((h) => [h.id, h.ageSeconds]));
    pressE(sim);
    expect(sim.snapshot().slots[1]?.instanceId).toBe('arena-w002');
  });
});

describe('garantia de cápsula (O-01) e conservação de cargas', () => {
  it('100 mortes elegíveis em menos de 30 s ativos = 100 cápsulas físicas únicas, sem expiração por capacidade', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.setPlayerPosition(560, 280);
    for (let i = 0; i < 100; i++) {
      const id = sim.spawnTestEnemy(250 + (i % 10) * 6, 150 + Math.floor(i / 10) * 12, { frozen: true });
      expect(id).not.toBeNull();
      sim.killTestEnemy(id ?? -1);
      if (i % 10 === 0) sim.step();
    }
    expect(sim.time).toBeLessThan(30);
    const s = sim.snapshot();
    expect(s.capsules).toHaveLength(100);
    expect(new Set(s.capsules.map((c) => c.id)).size).toBe(100);
    expect(new Set(s.capsules.map((c) => c.key)).size).toBe(100);
    expect(new Set(s.capsules.map((c) => c.enemyId)).size).toBe(100);
    expect(ofType(events, 'capsuleExpired')).toHaveLength(0);
    expect(s.capsulePool).toEqual({ capacity: 128, live: 100 });
    expect(ofType(events, 'pickupPoolGrown').map((e) => e.capacity)).toEqual([64, 128]);
  });

  it('nenhum ciclo de E, troca ou recarga cria carga; tiro −1; caixa +6 uma única vez', () => {
    const sim = survivalSim({ lab: true, waves: false });
    const total0 = sim.totalCharges();
    for (let i = 0; i < 6; i++) {
      pressE(sim);
      steps(sim, HOLD_STEPS);
      releaseE(sim);
      sim.queueAction(i % 2 === 0 ? 'weapon-next' : 'weapon-prev');
      sim.step();
    }
    expect(sim.totalCharges()).toBe(total0);
    sim.setWeaponAmmo(0, 1, 5);
    const total1 = sim.totalCharges();
    sim.queueAction('reload');
    steps(sim, 120);
    expect(sim.totalCharges()).toBe(total1);
    sim.setAim(SPAWN.x + 300, SPAWN.y - 25);
    sim.input.fire = true;
    sim.step();
    sim.input.fire = false;
    expect(sim.totalCharges()).toBe(total1 - 1);
    expect(total0).toBeGreaterThan(0);
    sim.setPlayerPosition(80, 100);
    pressE(sim);
    releaseE(sim);
    pressE(sim);
    releaseE(sim);
    expect(sim.totalCharges()).toBe(total1 - 1 + 6);
  });
});

describe('regressão F-01/U39: relógios de pickup e hold em passos inteiros', () => {
  it('cápsula: 1500 passos → remainingSeconds === 5 exato no HUD; expira exatamente no passo 1800', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.spawnTestCapsule(500, 100);
    steps(sim, 1500);
    expect(sim.snapshot().capsules[0]?.remainingSeconds).toBe(5);
    const ctrl = new GameController(survivalCfg);
    ctrl.sim.setWavesEnabled(false);
    ctrl.sim.spawnTestCapsule(500, 100);
    steps(ctrl.sim, 1500);
    expect(ctrl.hudSnapshot().capsules[0]?.remainingSeconds).toBe(5);
    steps(sim, 299);
    expect(sim.snapshot().capsules[0]?.remainingSeconds).toBe(1 / 60);
    expect(ofType(events, 'capsuleExpired')).toHaveLength(0);
    sim.step();
    expect(sim.tick).toBe(1800);
    expect(ofType(events, 'capsuleExpired')).toHaveLength(1);
  });

  it('coração: 20 s exatos no nascimento, 5 exatos em 900 passos; expira exatamente no passo 1200', () => {
    const sim = survivalSim({ waves: false });
    const events = recordEvents(sim);
    sim.spawnTestHeart(500, 110);
    expect(sim.snapshot().hearts[0]?.remainingSeconds).toBe(20);
    steps(sim, 900);
    expect(sim.snapshot().hearts[0]?.remainingSeconds).toBe(5);
    steps(sim, 299);
    expect(ofType(events, 'heartExpired')).toHaveLength(0);
    sim.step();
    expect(sim.tick).toBe(1200);
    expect(ofType(events, 'heartExpired')).toHaveLength(1);
  });

  it('cápsula nascida no meio da tentativa: 30 s exatos no nascimento e 5 s exatos 1500 passos depois', () => {
    const sim = survivalSim({ waves: false });
    steps(sim, 777);
    sim.spawnTestCapsule(500, 100);
    expect(sim.snapshot().capsules[0]?.remainingSeconds).toBe(30);
    steps(sim, 1500);
    expect(sim.snapshot().capsules[0]?.remainingSeconds).toBe(5);
  });

  it('hold de E: progresso é k/30 exato em cada passo (quadro do anel sem erro), confirma no 30º passo', () => {
    const sim = survivalSim({ lab: true });
    steps(sim, 4321);
    sim.setPlayerPosition(SPAWN.x, SPAWN.y);
    pressE(sim);
    for (let k = 1; k < HOLD_STEPS; k++) {
      sim.step();
      const p = sim.snapshot().interaction.holdProgress;
      expect(p).toBe(k / HOLD_STEPS);
      expect(Math.floor(p * 15)).toBe(Math.floor((k * 15) / HOLD_STEPS));
    }
    sim.step();
    expect(sim.snapshot().slots[0]?.instanceId).toBe('arena-w002');
  });
});

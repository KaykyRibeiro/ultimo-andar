import { describe, expect, it } from 'vitest';
import { cfg, fireOnce, labSim, ofType, recordEvents, steps, stepsFor, totalAmmo } from './helpers';

const RELOAD = cfg.weapons.W001.reloadSeconds;

describe('munição e recarga interrompível', () => {
  it('recarga interrompida por troca não cria munição; concluída transfere 3/7 → 10/0', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 3, 7);
    sim.queueAction('reload');
    sim.step();
    expect(ofType(events, 'reloadStarted')).toHaveLength(1);
    steps(sim, stepsFor(RELOAD) - 5);
    sim.queueAction('weapon-2');
    sim.step();
    expect(ofType(events, 'reloadCancelled')[0]?.reason).toBe('weapon-switch');
    expect([sim.weapons[0]?.magazine, sim.weapons[0]?.reserve]).toEqual([3, 7]);
    sim.queueAction('weapon-1');
    steps(sim, stepsFor(RELOAD) + 5);
    expect([sim.weapons[0]?.magazine, sim.weapons[0]?.reserve]).toEqual([3, 7]);
    expect(sim.weapons[0]?.reload).toBe('none');

    sim.queueAction('reload');
    sim.step();
    steps(sim, stepsFor(RELOAD) - 1);
    expect(sim.weapons[0]?.magazine).toBe(3);
    sim.step();
    expect([sim.weapons[0]?.magazine, sim.weapons[0]?.reserve]).toEqual([10, 0]);
    expect(ofType(events, 'reloadCompleted')[0]?.transferred).toBe(7);
  });

  it('recarga interrompida por dash ou início de cura também conserva os números', () => {
    for (const interrupt of ['dash', 'heal'] as const) {
      const sim = labSim();
      const events = recordEvents(sim);
      sim.setPlayerPosition(300, 176);
      sim.setPlayerHealth(50);
      sim.setWeaponAmmo(0, 3, 7);
      sim.queueAction('reload');
      steps(sim, 30);
      sim.queueAction(interrupt);
      sim.step();
      expect(ofType(events, 'reloadCancelled')[0]?.reason).toBe(interrupt === 'dash' ? 'dash' : 'heal-start');
      steps(sim, stepsFor(RELOAD) * 2);
      expect([sim.weapons[0]?.magazine, sim.weapons[0]?.reserve]).toEqual([3, 7]);
    }
  });

  it('recarga dura exatamente reloadSeconds e, após um tiro, só começa ao fim da cadência', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 5, 20);
    fireOnce(sim, 400, 176);
    const shotTime = sim.time;
    sim.queueAction('reload');
    sim.step();
    expect(ofType(events, 'reloadStarted')[0]?.waitingCadence).toBe(true);
    while (ofType(events, 'reloadCompleted').length === 0) sim.step();
    expect(sim.time - shotTime).toBeCloseTo(cfg.weapons.W001.intervalSeconds + RELOAD, 6);
  });

  it('R é recusado com carregador cheio, sem reserva e durante cura', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.queueAction('reload');
    sim.step();
    sim.setWeaponAmmo(0, 3, 0);
    sim.queueAction('reload');
    sim.step();
    sim.setWeaponAmmo(0, 3, 5);
    sim.setPlayerHealth(40);
    sim.queueAction('heal');
    sim.queueAction('reload');
    sim.step();
    expect(ofType(events, 'reloadRejected').map((e) => e.reason)).toEqual(['full', 'noReserve', 'state']);
  });

  it('tiro emitido reduz carregador + reserva em exatamente uma carga; troca conserva', () => {
    const sim = labSim();
    sim.setPlayerPosition(112, 176);
    for (const slot of [0, 1, 2]) {
      sim.queueAction(`weapon-${slot + 1}` as 'weapon-1');
      steps(sim, 60);
      const totals = [0, 1, 2].map((s) => totalAmmo(sim, s));
      fireOnce(sim, 500, 176);
      steps(sim, 2);
      expect(totalAmmo(sim, slot)).toBe((totals[slot] ?? 0) - 1);
      for (const other of [0, 1, 2].filter((s) => s !== slot)) expect(totalAmmo(sim, other)).toBe(totals[other]);
    }
  });

  it('carregador vazio não dispara e não rola crítico', () => {
    const sim = labSim({ critical: true });
    const events = recordEvents(sim);
    sim.setWeaponAmmo(0, 0, 10);
    fireOnce(sim, 400, 176);
    expect(ofType(events, 'shotFired')).toHaveLength(0);
    expect(ofType(events, 'shotRejected')[0]?.reason).toBe('empty');
    expect(totalAmmo(sim, 0)).toBe(10);
  });

  it('cadência continua correndo com a arma inativa e não zera na troca', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.queueAction('weapon-2');
    sim.step();
    fireOnce(sim, 400, 176);
    sim.queueAction('weapon-1');
    sim.step();
    sim.queueAction('weapon-2');
    sim.step();
    sim.input.fire = true;
    sim.setAim(400, 176);
    while (ofType(events, 'shotFired').length < 2) sim.step();
    const [a, b] = ofType(events, 'shotFired');
    expect(((b?.tick ?? 0) - (a?.tick ?? 0)) / 60).toBeCloseTo(cfg.weapons.W002.intervalSeconds, 6);
  });
});

describe('cápsulas', () => {
  it('cada morte gera exatamente uma cápsula, mesmo com vários pellets no mesmo passo', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const id = sim.spawnTestEnemy(112 + 26, 176, { frozen: true });
    sim.setPlayerPosition(112, 176);
    sim.queueAction('weapon-3');
    sim.step();
    fireOnce(sim, 300, 176);
    steps(sim, 30);
    expect(ofType(events, 'enemyDamaged').filter((e) => e.enemyId === id).length).toBeGreaterThanOrEqual(3);
    expect(ofType(events, 'enemyDied')).toHaveLength(1);
    const caps = ofType(events, 'capsuleSpawned');
    expect(caps).toHaveLength(1);
    expect(caps[0]?.enemyId).toBe(id);
  });

  it('W002 matando dois E001 em linha gera uma cápsula por morto', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.spawnTestEnemy(200, 176, { frozen: true });
    sim.spawnTestEnemy(240, 176, { frozen: true });
    sim.setPlayerPosition(112, 176);
    sim.queueAction('weapon-2');
    sim.step();
    fireOnce(sim, 400, 176);
    steps(sim, 30);
    expect(ofType(events, 'enemyDied')).toHaveLength(2);
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(2);
    expect(new Set(ofType(events, 'capsuleSpawned').map((e) => e.enemyId)).size).toBe(2);
  });

  it('coleta soma uma carga à reserva da arma ativa; reserva cheia deixa no chão até trocar', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(112, 176);
    sim.setWeaponAmmo(0, 0, cfg.weapons.W001.reserveCapacity);
    const cap = sim.spawnTestCapsule(120, 176);
    steps(sim, 3);
    expect(sim.snapshot().capsules.map((c) => c.id)).toEqual([cap]);
    expect(sim.weapons[0]?.magazine).toBe(0);
    expect(ofType(events, 'capsuleRejectedReserveFull')).toHaveLength(1);
    const reserve2 = sim.weapons[1]?.reserve ?? 0;
    sim.queueAction('weapon-2');
    sim.step();
    expect(sim.snapshot().capsules).toHaveLength(0);
    expect(sim.weapons[1]?.reserve).toBe(reserve2 + 1);
    expect(sim.weapons[1]?.magazine).toBe(cfg.weapons.W002.initialMagazine);
    expect(ofType(events, 'capsuleCollected')[0]?.slot).toBe(1);
  });

  it('cápsula em ponto inválido (dentro da mesa) é projetada ao ponto livre mais próximo', () => {
    const sim = labSim();
    sim.spawnTestCapsule(190, 110);
    const c = sim.snapshot().capsules[0];
    expect(c).toBeDefined();
    const insideTable = (c?.x ?? 0) > 160 && (c?.x ?? 0) < 224 && (c?.y ?? 0) > 96 && (c?.y ?? 0) < 128;
    expect(insideTable).toBe(false);
  });

  it('expira após 30 s de combate ativo', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.spawnTestCapsule(500, 300);
    steps(sim, stepsFor(cfg.ammunition.lifetimeActiveCombatSeconds) - 1);
    expect(ofType(events, 'capsuleExpired')).toHaveLength(0);
    sim.step();
    expect(ofType(events, 'capsuleExpired')).toHaveLength(1);
  });
});

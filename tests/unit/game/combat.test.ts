import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../src/game/core/simulation';
import { cfg, labSim, ofType, recordEvents, steps, stepsFor } from './helpers';

const A = cfg.enemy.attack;

/** E001 já a menos de 28 dos pés, com visão: entra em TELEGRAPH no primeiro passo. */
function biteSetup(sim: Simulation) {
  sim.setPlayerPosition(200, 176);
  const id = sim.spawnTestEnemy(225, 176);
  if (id === null) throw new Error('spawn falhou');
  return id;
}

describe('E001: compromisso e mordida', () => {
  it('telegráfico de 0,55 s, mordida de 14, recuperação e intervalo antes da próxima preparação', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    biteSetup(sim);
    sim.step();
    expect(sim.enemies.find((e) => e.active)?.state).toBe('TELEGRAPH');
    const telegraphTick = sim.tick;
    while (ofType(events, 'damageTaken').length === 0) sim.step();
    expect((sim.tick - telegraphTick) / 60).toBeCloseTo(A.telegraphSeconds, 6);
    expect(sim.player.health).toBe(cfg.player.maxHealth - cfg.enemy.damage);
    while (ofType(events, 'enemyTelegraph').length < 2) sim.step();
    const [t1, t2] = ofType(events, 'enemyTelegraph');
    const gap = ((t2?.tick ?? 0) - (t1?.tick ?? 0)) / 60;
    expect(gap).toBeGreaterThanOrEqual(A.telegraphSeconds + A.activeSeconds + A.recoverySeconds + A.additionalIntervalSeconds - 1e-6);
  });

  it('área anunciada fica fixa: mover lateralmente durante o aviso evita o dano', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    biteSetup(sim);
    sim.step();
    const area = sim.snapshot().enemies[0]?.attackArea;
    expect(area).toBeTruthy();
    // Para o norte (o armário fica logo ao sul).
    sim.input.moveY = -1;
    steps(sim, stepsFor(0.3));
    sim.input.moveY = 0;
    const areaLater = sim.snapshot().enemies[0]?.attackArea;
    expect(areaLater).toEqual(area);
    steps(sim, stepsFor(A.telegraphSeconds + A.activeSeconds));
    expect(ofType(events, 'damageTaken')).toHaveLength(0);
  });

  it('E001 morto antes da execução não morde', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const id = biteSetup(sim);
    steps(sim, 10);
    sim.killTestEnemy(id);
    steps(sim, 60);
    expect(ofType(events, 'damageTaken')).toHaveLength(0);
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(1);
  });

  it('proteção pós-dano de 0,6 s bloqueia sem renovar; dash inicial protege', () => {
    const sim = labSim();
    biteSetup(sim);
    while (sim.player.health === cfg.player.maxHealth) sim.step();
    const hitTime = sim.time;
    expect(sim.isPostDamageProtected()).toBe(true);
    steps(sim, stepsFor(cfg.player.postDamageProtectionSeconds) - 1);
    expect(sim.isPostDamageProtected()).toBe(true);
    sim.step();
    expect(sim.isPostDamageProtected()).toBe(false);
    expect(sim.time - hitTime).toBeCloseTo(cfg.player.postDamageProtectionSeconds, 6);
  });

  // P07 encostada na parede esquerda; dash para oeste não desloca, mas mantém a janela de 0,18 s.
  function wallDashSetup(sim: Simulation): void {
    sim.setPlayerPosition(32 + cfg.player.radius + cfg.combat.clearanceEpsilon, 176);
    if (sim.spawnTestEnemy(32 + cfg.player.radius + 25, 176) === null) throw new Error('spawn falhou');
    sim.step(); // tick 1: TELEGRAPH; a mordida fica ativa no tick 1 + 33
  }
  const attackTick = 1 + Math.round(A.telegraphSeconds * 60);

  it('mordida nos primeiros 0,12 s do dash é bloqueada e consome o único teste do ataque', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    wallDashSetup(sim);
    steps(sim, attackTick - 1 - sim.tick);
    sim.input.moveX = -1;
    sim.queueAction('dash');
    sim.step();
    expect(sim.tick).toBe(attackTick);
    expect(ofType(events, 'damageBlocked')).toHaveLength(1);
    steps(sim, 20);
    expect(ofType(events, 'damageTaken')).toHaveLength(0);
  });

  it('mordida depois de início + 0,12 s e antes do fim do dash aplica dano', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    wallDashSetup(sim);
    // Dash começa 8 passos (0,133 s) antes da mordida ativa: fora dos 0,12 s, ainda dentro dos 0,18 s.
    steps(sim, attackTick - 9 - sim.tick);
    sim.input.moveX = -1;
    sim.queueAction('dash');
    sim.step();
    sim.input.moveX = 0;
    steps(sim, attackTick - sim.tick);
    expect(sim.player.dashActive).toBe(true);
    expect(ofType(events, 'damageTaken')).toHaveLength(1);
  });

  it('morte prevalece: vida <= 0 trava ações, cancela recarga e informa causa e maior dano em 5 s', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerHealth(20);
    sim.setWeaponAmmo(0, 3, 7);
    biteSetup(sim);
    while (ofType(events, 'enemyTelegraph').length < 2) sim.step();
    // Recarga iniciada 0,55 s antes da segunda mordida (fatal): a morte a cancela.
    sim.queueAction('reload');
    while (sim.player.alive) sim.step();
    const died = ofType(events, 'playerDied')[0];
    expect(died?.cause).toEqual({ attackName: 'Mordida', enemyName: cfg.enemy.name, amount: cfg.enemy.damage });
    expect(died?.topDamageLast5s).toEqual({ enemyName: cfg.enemy.name, total: 28, hits: 2 });
    expect(died?.seed).toBe(cfg.seed);
    expect(ofType(events, 'reloadCancelled').some((e) => e.reason === 'death')).toBe(true);
    expect([sim.weapons[0]?.magazine, sim.weapons[0]?.reserve]).toEqual([3, 7]);
    sim.queueAction('dash');
    sim.input.fire = true;
    steps(sim, 10);
    expect(ofType(events, 'dashStarted')).toHaveLength(0);
    expect(sim.snapshot().phase).toBe('dead');
  });
});

describe('cura (Q)', () => {
  it('conclui em 0,65 s, consome um frasco e cura até 35', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerHealth(50);
    sim.queueAction('heal');
    sim.step();
    steps(sim, stepsFor(cfg.player.healing.useSeconds) - 1);
    expect(sim.player.health).toBe(50);
    sim.step();
    expect(sim.player.health).toBe(85);
    expect(sim.player.flasks).toBe(cfg.player.healing.initialFlasks - 1);
    expect(ofType(events, 'healCompleted')).toHaveLength(1);
  });

  it('dano válido antes de 0,65 s interrompe sem gastar frasco', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerHealth(60);
    biteSetup(sim);
    sim.step();
    steps(sim, stepsFor(0.2));
    sim.queueAction('heal');
    while (ofType(events, 'damageTaken').length === 0) sim.step();
    expect(ofType(events, 'healInterrupted')[0]?.reason).toBe('damage');
    expect(sim.player.flasks).toBe(cfg.player.healing.initialFlasks);
  });

  it('vida cheia ou sem frascos: recusada', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.queueAction('heal');
    sim.step();
    sim.setPlayerHealth(50);
    sim.setFlasks(0);
    sim.queueAction('heal');
    sim.step();
    expect(ofType(events, 'healRejected').map((e) => e.reason)).toEqual(['fullHealth', 'noFlask']);
  });

  it('durante a cura a velocidade cai a 60% e o disparo fica bloqueado', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(112, 176);
    sim.setPlayerHealth(50);
    sim.queueAction('heal');
    sim.step();
    const x0 = sim.player.x;
    sim.input.moveX = 1;
    sim.input.fire = true;
    sim.setAim(400, 176);
    steps(sim, 10);
    expect(sim.player.x - x0).toBeCloseTo(cfg.player.moveSpeed * cfg.player.healing.movementMultiplier * (10 / 60), 6);
    expect(ofType(events, 'shotFired')).toHaveLength(0);
  });
});

describe('movimento', () => {
  it('diagonal tem o mesmo módulo de velocidade que o eixo', () => {
    const sim = labSim();
    sim.setPlayerPosition(300, 176);
    sim.input.moveX = 1;
    sim.input.moveY = 1;
    sim.step();
    const d = Math.hypot(sim.player.x - 300, sim.player.y - 176);
    expect(d).toBeCloseTo(cfg.player.moveSpeed / 60, 9);
  });

  it('caminhada não atravessa paredes nem mobília', () => {
    const sim = labSim();
    sim.setPlayerPosition(144, 112);
    sim.input.moveX = 1;
    steps(sim, 120);
    expect(sim.player.x).toBeLessThan(160 - cfg.player.radius + 1e-6);
  });
});

import { describe, expect, it } from 'vitest';
import { circleBlockedStatic } from '../../../src/game/core/arena';
import { Simulation } from '../../../src/game/core/simulation';
import { cfg, labSim, ofType, recordEvents, steps } from './helpers';

function killAllMaterialized(sim: Simulation): void {
  for (const e of sim.enemies) if (e.active && e.state !== 'SPAWN_WARNING') sim.killTestEnemy(e.id);
}

describe('ondas de laboratório', () => {
  it('sequência 2/4/6, 12 mortes, 12 cápsulas, termina em LOOT sem quarta onda', () => {
    const sim = labSim({ waves: true });
    sim.playerInvulnerable = true;
    const events = recordEvents(sim);
    for (let i = 0; i < 60 * 60 && sim.waves.phase !== 'loot'; i++) {
      sim.step();
      killAllMaterialized(sim);
    }
    expect(sim.waves.phase).toBe('loot');
    expect(ofType(events, 'waveStarted').map((e) => e.enemies)).toEqual([2, 4, 6]);
    expect(ofType(events, 'enemyMaterialized')).toHaveLength(12);
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(12);
    expect(ofType(events, 'lootStarted')).toHaveLength(1);
    steps(sim, 60 * 10);
    expect(ofType(events, 'waveStarted')).toHaveLength(3);
  });

  it('primeira onda surge após 1 s com aviso de 0,9 s nos pontos s0/s1', () => {
    const sim = labSim({ waves: true });
    const events = recordEvents(sim);
    while (ofType(events, 'enemyMaterialized').length < 2) sim.step();
    const warn = ofType(events, 'enemySpawnWarning');
    expect(warn.map((e) => e.spawnPointId)).toEqual(['s0', 's1']);
    expect((warn[0]?.tick ?? 0) / 60).toBeCloseTo(cfg.arena.waves.initialDelaySeconds, 6);
    const mat = ofType(events, 'enemyMaterialized')[0];
    expect(((mat?.tick ?? 0) - (warn[0]?.tick ?? 0)) / 60).toBeCloseTo(cfg.enemy.spawnWarningSeconds, 6);
  });

  it('ponto perto demais de P07 é trocado pelo próximo válido; aviso ocupado é reprogramado', () => {
    const sim = labSim({ waves: true });
    const events = recordEvents(sim);
    const s0 = sim.arena.spawnPoints.find((p) => p.id === 's0');
    expect(s0).toBeDefined();
    sim.setPlayerPosition((s0?.x ?? 0) - 40, s0?.y ?? 0);
    while (ofType(events, 'enemySpawnWarning').length < 2) sim.step();
    const ids = ofType(events, 'enemySpawnWarning').map((e) => e.spawnPointId);
    expect(ids).not.toContain('s0');
    // Ocupar a reserva durante o aviso: a emissão volta à fila sem gerar loot.
    const target = ofType(events, 'enemySpawnWarning')[0];
    sim.setPlayerPosition((target?.x ?? 0) - 30, target?.y ?? 0);
    sim.step();
    expect(ofType(events, 'enemySpawnRescheduled').length).toBeGreaterThanOrEqual(1);
    expect(ofType(events, 'capsuleSpawned')).toHaveLength(0);
  });

  it('cápsulas não expiram em LOOT', () => {
    const sim = labSim({ waves: true });
    sim.playerInvulnerable = true;
    for (let i = 0; i < 60 * 60 && sim.waves.phase !== 'loot'; i++) {
      sim.step();
      killAllMaterialized(sim);
    }
    const before = sim.snapshot().capsules.map((c) => [c.id, c.ageSeconds]);
    steps(sim, 60 * 40);
    expect(sim.snapshot().capsules.map((c) => [c.id, c.ageSeconds])).toEqual(before);
  });

  it('morte de P07 cancela a fila de ondas', () => {
    const sim = labSim({ waves: true });
    steps(sim, 70);
    sim.setPlayerHealth(0);
    expect(sim.waves.phase).toBe('stopped');
    steps(sim, 600);
    expect(sim.waves.pending).toHaveLength(0);
  });
});

describe('determinismo', () => {
  it('mesma seed e mesma entrada reproduzem o mesmo estado', () => {
    const run = () => {
      const sim = new Simulation(cfg);
      sim.playerInvulnerable = true;
      for (let i = 0; i < 60 * 20; i++) {
        sim.input.moveX = Math.sign(Math.sin(i / 37));
        sim.input.moveY = Math.sign(Math.cos(i / 53));
        sim.input.aimX = 320 + 200 * Math.cos(i / 20);
        sim.input.aimY = 176 + 120 * Math.sin(i / 20);
        sim.input.fire = i % 90 < 60;
        if (i % 97 === 0) sim.queueAction('dash');
        if (i % 211 === 0) sim.queueAction('weapon-next');
        if (i % 307 === 0) sim.queueAction('reload');
        sim.step();
      }
      return JSON.stringify(sim.snapshot());
    };
    expect(run()).toBe(run());
  });

  it('reinício recria o estado inicial e a mesma seed', () => {
    const sim = new Simulation(cfg);
    const initial = JSON.stringify(sim.snapshot());
    sim.input.moveX = 1;
    sim.input.fire = true;
    steps(sim, 200);
    sim.reset();
    expect(JSON.stringify(sim.snapshot())).toBe(initial);
  });
});

describe('IA de E001: navegação', () => {
  it('contorna o fosso (não bloqueia visão, bloqueia corpo) e chega a preparar a mordida', () => {
    const sim = labSim();
    sim.playerInvulnerable = true;
    // Fosso: x 416…480, y 96…160. P07 a oeste, E001 a leste, com visão por cima do fosso.
    sim.setPlayerPosition(390, 128);
    sim.spawnTestEnemy(510, 128);
    let reached = false;
    for (let i = 0; i < 60 * 6 && !reached; i++) {
      sim.step();
      const e = sim.enemies.find((k) => k.active);
      if (e && (e.state === 'TELEGRAPH' || e.state === 'ATTACK')) reached = true;
      if (e) expect(circleBlockedStatic(sim.arena, e.x, e.y, cfg.enemy.radius, cfg.combat.movementSolidTags)).toBe(false);
    }
    expect(reached).toBe(true);
  });

  it('sem visão (parede entre os dois) permanece IDLE', () => {
    const sim = labSim();
    sim.setPlayerPosition(300, 96);
    sim.spawnTestEnemy(380, 96);
    steps(sim, 120);
    expect(sim.enemies.find((e) => e.active)?.state).toBe('IDLE');
  });
});

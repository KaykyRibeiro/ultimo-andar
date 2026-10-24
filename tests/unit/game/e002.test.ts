import { describe, expect, it } from 'vitest';
import type { RunSimulation } from '../../../src/game/core/run';
import type { EnemyStateName } from '../../../src/shared/contract';
import { departCabin, ofType, recordEvents, runCfg, runSim, steps } from './helpers';

const e2 = runCfg.run!.enemyE002;
const ticks = (s: number) => Math.round(s * 60);

/** R0 vazia (entrada sem população): E002 de teste materializado diante de P07. */
function arena(seed = 61): RunSimulation {
  const sim = runSim(seed);
  departCabin(sim);
  sim.setWavesEnabled(false);
  return sim;
}

function stateOf(sim: RunSimulation, id: number): EnemyStateName | null {
  return sim.snapshot().enemies.find((e) => e.id === id)?.state ?? null;
}

describe('E002 — Morcego de Duto', () => {
  it('parâmetros da ficha: vida 18, colisor r8, armadura 0, frame 48×48 pivô (24,38)', () => {
    const sim = arena();
    const id = sim.spawnTestEnemy(300, 120, { kind: 'E002' })!;
    const e = sim.snapshot().enemies.find((k) => k.id === id)!;
    expect(e.kind).toBe('E002');
    expect(e.health).toBe(e2.health);
    expect(e.radius).toBe(e2.colliderRadius);
    expect(e2.frame).toEqual({ width: 48, height: 48, pivot: { x: 24, y: 38 } });
  });

  it('APPROACH → TELEGRAPH 0,65 s → DIVE 0,35 s → LANDED 1 s → REPOSITION 0,45 s; trajetória fixa, um impacto de 12', () => {
    const sim = arena();
    const ev = recordEvents(sim);
    expect(sim.setPlayerPosition(200, 176)).toBe(true);
    const id = sim.spawnTestEnemy(380, 176, { kind: 'E002' })!;
    const seen: Array<{ state: EnemyStateName; tick: number }> = [];
    let last: EnemyStateName | null = null;
    let target: { x: number; y: number } | null = null;
    for (let i = 0; i < 60 * 5 && !seen.some((k) => k.state === 'REPOSITION'); i++) {
      sim.step();
      const st = stateOf(sim, id);
      if (st && st !== last) {
        seen.push({ state: st, tick: sim.tick });
        last = st;
        if (st === 'TELEGRAPH') {
          target = sim.snapshot().enemies.find((k) => k.id === id)!.diveLine!.to;
          // Sem homing: P07 sai da linha logo após o compromisso.
          sim.setPlayerPosition(200, 250);
        }
      }
    }
    const order = seen.map((k) => k.state);
    expect(order.slice(0, 5)).toEqual(['APPROACH', 'TELEGRAPH', 'DIVE', 'LANDED', 'REPOSITION']);
    const at = (s: EnemyStateName) => seen.find((k) => k.state === s)!.tick;
    expect(at('DIVE') - at('TELEGRAPH')).toBe(ticks(e2.telegraphSeconds));
    expect(at('LANDED') - at('DIVE')).toBe(ticks(e2.diveSeconds));
    expect(at('REPOSITION') - at('LANDED')).toBe(ticks(e2.landingRecoverySeconds));
    // Termina exatamente no fim anunciado (resolvido no telegráfico), mesmo com P07 fora da linha.
    const landed = ofType(ev, 'enemyTelegraph')[0]!;
    expect(target).toEqual({ x: landed.x, y: landed.y });
    expect(ofType(ev, 'damageTaken')).toHaveLength(0);
  });

  it('mergulho que atravessa P07 aplica 12 uma vez (passagem varrida, sem parar em cima)', () => {
    const sim = arena(62);
    const ev = recordEvents(sim);
    expect(sim.setPlayerPosition(250, 176)).toBe(true);
    sim.spawnTestEnemy(370, 176, { kind: 'E002' });
    for (let i = 0; i < 60 * 3 && ofType(ev, 'damageTaken').length === 0; i++) sim.step();
    const hits = ofType(ev, 'damageTaken');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.amount).toBe(e2.damage);
    expect(hits[0]?.attackName).toBe('Mergulho');
    steps(sim, 30);
    expect(ofType(ev, 'damageTaken')).toHaveLength(1);
  });

  it('mergulho para antes da parede: fim nunca dentro de sólido', () => {
    const sim = arena(63);
    // P07 colada à parede de cima; o morcego mergulha na direção dela.
    expect(sim.setPlayerPosition(300, 32 + 9.5)).toBe(true);
    sim.playerInvulnerable = true;
    const id = sim.spawnTestEnemy(300, 150, { kind: 'E002' })!;
    for (let i = 0; i < 60 * 3; i++) {
      sim.step();
      const e = sim.snapshot().enemies.find((k) => k.id === id);
      if (e) expect(e.y - e.radius).toBeGreaterThanOrEqual(32 - 1e-6);
    }
  });

  it('morte elegível: uma cápsula, uma moeda e rolagem de coração; uma vez só', () => {
    const sim = arena(64);
    const ev = recordEvents(sim);
    const id = sim.spawnTestEnemy(300, 120, { kind: 'E002', frozen: true })!;
    sim.setNextHeartRolls([0]);
    sim.killTestEnemy(id);
    sim.killTestEnemy(id);
    expect(ofType(ev, 'capsuleSpawned').filter((c) => c.enemyId === id)).toHaveLength(1);
    expect(ofType(ev, 'coinSpawned').filter((c) => c.key === `enemy-${id}`)).toHaveLength(1);
    expect(ofType(ev, 'heartSpawned').filter((c) => c.enemyId === id)).toHaveLength(1);
  });
});

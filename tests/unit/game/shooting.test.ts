import { describe, expect, it } from 'vitest';
import { lineAabb } from '../../../src/game/core/geometry';
import { dirFromDeg } from '../../../src/game/core/math';
import { cfg, fireOnce, labSim, ofType, recordEvents, steps, totalAmmo } from './helpers';

const R = cfg.player.radius;
const EPS = cfg.combat.clearanceEpsilon;
// wall-inner-north: tiles (10,2) 1×2 → x 320…352, y 64…128.
const WALL = { minX: 320, minY: 64, maxX: 352, maxY: 128 };

function crossesWall(ax: number, ay: number, bx: number, by: number): boolean {
  const iv = lineAabb(ax, ay, bx - ax, by - ay, WALL.minX, WALL.minY, WALL.maxX, WALL.maxY);
  return iv !== null && iv.t1 > 0 && iv.t0 < 1;
}

describe('disparo colado em parede', () => {
  it('mirando a parede encostada: não cria projétil, não gasta carga nem rola crítico', () => {
    const sim = labSim({ critical: true });
    const events = recordEvents(sim);
    // Encostado na parede esquerda (x 0…32).
    expect(sim.setPlayerPosition(32 + R + EPS, 176)).toBe(true);
    const before = totalAmmo(sim, 0);
    fireOnce(sim, 0, 176);
    expect(ofType(events, 'shotFired')).toHaveLength(0);
    expect(ofType(events, 'shotBlockedByWall')).toHaveLength(1);
    expect(totalAmmo(sim, 0)).toBe(before);
    expect(sim.snapshot().projectiles).toHaveLength(0);
  });

  it('em 16 rumos encostado na parede interna, nenhum projétil atravessa e só tiro emitido gasta carga', () => {
    for (const side of ['west', 'south'] as const) {
      for (let k = 0; k < 16; k++) {
        const sim = labSim();
        const events = recordEvents(sim);
        const pos = side === 'west' ? { x: WALL.minX - R - EPS, y: 96 } : { x: 336, y: WALL.maxY + R + EPS };
        expect(sim.setPlayerPosition(pos.x, pos.y)).toBe(true);
        const d = dirFromDeg(k * 22.5);
        const before = totalAmmo(sim, 0);
        fireOnce(sim, pos.x + d.x * 200, pos.y + d.y * 200);
        const fired = ofType(events, 'shotFired').length;
        expect(totalAmmo(sim, 0)).toBe(before - fired);
        // Acompanhar todos os projéteis até expirarem; nenhum trecho pode cruzar o interior da parede.
        const last = new Map<number, { x: number; y: number }>();
        for (const q of sim.snapshot().projectiles) last.set(q.id, { x: pos.x, y: pos.y });
        for (let i = 0; i < 90; i++) {
          for (const q of sim.snapshot().projectiles) {
            const prev = last.get(q.id) ?? { x: q.x, y: q.y };
            expect(crossesWall(prev.x, prev.y, q.x, q.y), `${side} rumo ${k}`).toBe(false);
            last.set(q.id, { x: q.x, y: q.y });
          }
          sim.step();
        }
      }
    }
  });

  it('inimigo atrás da parede não é atingido por tiro colado nem por tiro afastado', () => {
    for (const x of [WALL.minX - R - EPS, 290]) {
      const sim = labSim();
      const events = recordEvents(sim);
      const enemy = sim.spawnTestEnemy(370, 96, { frozen: true });
      expect(enemy).not.toBeNull();
      sim.setPlayerPosition(x, 96);
      fireOnce(sim, 370, 96);
      steps(sim, 60);
      expect(ofType(events, 'enemyDamaged')).toHaveLength(0);
    }
  });

  it('tiro bloqueado na emissão não consome cadência: ao sair da parede dispara no mesmo passo', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(32 + R + EPS, 176);
    sim.setAim(0, 176);
    sim.input.fire = true;
    sim.step();
    sim.setAim(200, 176);
    sim.step();
    expect(ofType(events, 'shotFired')).toHaveLength(1);
  });
});

describe('disparo e dano', () => {
  it('W001 mata E001 (20) com um tiro sem crítico e debita uma carga', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const id = sim.spawnTestEnemy(220, 176, { frozen: true });
    sim.setPlayerPosition(112, 176);
    fireOnce(sim, 220, 176);
    steps(sim, 20);
    const dmg = ofType(events, 'enemyDamaged');
    expect(dmg).toHaveLength(1);
    expect(dmg[0]?.amount).toBe(20);
    expect(ofType(events, 'enemyDied').map((e) => e.enemyId)).toEqual([id]);
    expect(sim.weapons[0]?.magazine).toBe(11);
  });

  it('W002 perfura: primeiro alvo 48, segundo 28,8, um único gasto', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const a = sim.spawnTestEnemy(200, 176, { frozen: true, health: 100 });
    const b = sim.spawnTestEnemy(260, 176, { frozen: true, health: 100 });
    const c = sim.spawnTestEnemy(320, 176, { frozen: true, health: 100 });
    sim.setPlayerPosition(112, 176);
    sim.queueAction('weapon-2');
    sim.step();
    const before = totalAmmo(sim, 1);
    fireOnce(sim, 400, 176);
    steps(sim, 30);
    const dmg = ofType(events, 'enemyDamaged');
    expect(dmg.map((e) => [e.enemyId, e.amount])).toEqual([
      [a, 48],
      [b, 48 * 0.6],
    ]);
    expect(dmg.some((e) => e.enemyId === c)).toBe(false);
    expect(totalAmmo(sim, 1)).toBe(before - 1);
  });

  it('W003: seis pellets, uma carga, até 54 no mesmo alvo (fixture com vida alta)', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const id = sim.spawnTestEnemy(112 + 26, 176, { frozen: true, health: 500 });
    sim.setPlayerPosition(112, 176);
    sim.queueAction('weapon-3');
    sim.step();
    const before = totalAmmo(sim, 2);
    fireOnce(sim, 300, 176);
    steps(sim, 5);
    const shot = ofType(events, 'shotFired')[0];
    expect(shot?.projectiles).toBe(6);
    const dmg = ofType(events, 'enemyDamaged').filter((e) => e.enemyId === id);
    expect(dmg).toHaveLength(6);
    expect(dmg.reduce((s, e) => s + e.amount, 0)).toBeCloseTo(54, 9);
    expect(new Set(dmg.map((e) => e.activationId)).size).toBe(1);
    expect(totalAmmo(sim, 2)).toBe(before - 1);
  });

  it('crítico é rolado uma vez por ativação e compartilhado pelos pellets', () => {
    const sim = labSim({ critical: true });
    const events = recordEvents(sim);
    sim.spawnTestEnemy(112 + 26, 176, { frozen: true, health: 1e9 });
    sim.setPlayerPosition(112, 176);
    sim.queueAction('weapon-3');
    sim.setAim(300, 176);
    sim.input.fire = true;
    steps(sim, 60 * 10);
    const dmg = ofType(events, 'enemyDamaged');
    const byActivation = new Map<number, Set<boolean>>();
    for (const e of dmg) byActivation.set(e.activationId, (byActivation.get(e.activationId) ?? new Set()).add(e.critical));
    expect(byActivation.size).toBeGreaterThan(1);
    for (const flags of byActivation.values()) expect(flags.size).toBe(1);
  });
});

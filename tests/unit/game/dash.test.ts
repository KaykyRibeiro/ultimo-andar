import { describe, expect, it } from 'vitest';
import { buildArena, circleBlockedStatic } from '../../../src/game/core/arena';
import { computeDash } from '../../../src/game/core/dash';
import { cfg, labSim, ofType, recordEvents, steps, stepsFor } from './helpers';

const arena = buildArena(cfg);
const R = cfg.player.radius;
const EAST = { x: 1, y: 0 };

function dash(start: { x: number; y: number }, dir = EAST, bodies: Array<{ id: number; x: number; y: number; r: number }> = []) {
  return computeDash({
    arena,
    start,
    dir,
    distance: cfg.player.dash.distance,
    radius: R,
    clearance: cfg.combat.clearanceEpsilon,
    hardBlockTags: cfg.combat.dashHardBlockTags,
    passThroughTags: cfg.combat.dashPassThroughTags,
    passThroughBodies: bodies,
  });
}

const freeOfWalkSolids = (p: { x: number; y: number }) => !circleBlockedStatic(arena, p.x, p.y, R, cfg.combat.movementSolidTags);

describe('dash: varredura de trajeto', () => {
  it('cruza a mesa (x 160…224) e termina livre em (240, 112)', () => {
    const r = dash({ x: 144, y: 112 });
    expect(r.end.x).toBeCloseTo(240, 9);
    expect(r.end.y).toBe(112);
    expect(freeOfWalkSolids(r.end)).toBe(true);
  });

  it('mesa sem saída livre no alcance: para antes de x = 151, sem ficar no objeto', () => {
    const r = dash({ x: 128, y: 112 });
    expect(r.end.x).toBeLessThan(151);
    expect(r.end.x).toBeGreaterThan(151 - 0.1);
    expect(r.passThroughAdjusted).toBe(true);
    expect(freeOfWalkSolids(r.end)).toBe(true);
  });

  it('parede estrutural: para antes de x = 311 mesmo com destino nominal livre do outro lado', () => {
    const nominal = { x: 280 + 96, y: 80 };
    expect(freeOfWalkSolids(nominal)).toBe(true); // objeto fino: só o destino não basta
    const r = dash({ x: 280, y: 80 });
    expect(r.end.x).toBeLessThan(311);
    expect(r.end.x).toBeGreaterThan(311 - 0.1);
    expect(r.hardLimited).toBe(true);
  });

  it('fosso: para antes de x = 407 e não cruza x 416…480', () => {
    const r = dash({ x: 392, y: 112 });
    expect(r.end.x).toBeLessThan(407);
    expect(r.end.x).toBeGreaterThan(407 - 0.1);
    expect(r.hardLimited).toBe(true);
  });

  it('cruza a caixa (448…480) quando há saída livre dentro do alcance', () => {
    const r = dash({ x: 400, y: 240 });
    expect(r.end.x).toBeCloseTo(496, 9);
    expect(freeOfWalkSolids(r.end)).toBe(true);
  });

  it('atravessa corpo inimigo, mas não termina dentro dele', () => {
    const through = dash({ x: 112, y: 176 }, EAST, [{ id: 1, x: 160, y: 176, r: 8 }]);
    expect(through.end.x).toBeCloseTo(208, 9);
    const inside = dash({ x: 112, y: 176 }, EAST, [{ id: 1, x: 205, y: 176, r: 8 }]);
    expect(inside.end.x).toBeLessThan(205 - 8 - R);
  });

  it('oito direções a partir do centro livre nunca terminam em sólido nem cruzam bloqueadores absolutos', () => {
    for (const start of [arena.playerSpawn, { x: 300, y: 176 }, { x: 400, y: 112 }]) {
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const r = dash(start, { x: Math.cos(a), y: Math.sin(a) });
        expect(freeOfWalkSolids(r.end), `${start.x},${start.y} rumo ${k}`).toBe(true);
      }
    }
  });
});

describe('dash na simulação', () => {
  it('consome carga, dura 0,18 s, protege nos primeiros 0,12 s e cancela recarga', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(144, 112);
    sim.setWeaponAmmo(0, 3, 7);
    sim.queueAction('reload');
    sim.step();
    sim.input.moveX = 1;
    sim.queueAction('dash');
    sim.step();
    const start = sim.time;
    expect(ofType(events, 'reloadCancelled')[0]?.reason).toBe('dash');
    expect(sim.player.dashCharges).toBe(1);
    expect(sim.isDashInvulnerable()).toBe(true);
    let lastInvulnerable = 0;
    let firstVulnerable = Infinity;
    while (sim.player.dashActive) {
      if (sim.isDashInvulnerable()) lastInvulnerable = sim.time - start;
      else firstVulnerable = Math.min(firstVulnerable, sim.time - start);
      sim.step();
    }
    expect(sim.time - start).toBeGreaterThanOrEqual(cfg.player.dash.durationSeconds - 1e-9);
    expect(sim.time - start).toBeLessThan(cfg.player.dash.durationSeconds + 1 / 60);
    // Janela [início, início + 0,12): último instante protegido < 0,12 e primeiro desprotegido >= 0,12.
    expect(lastInvulnerable).toBeLessThan(cfg.player.dash.invulnerabilitySeconds);
    expect(firstVulnerable).toBeGreaterThanOrEqual(cfg.player.dash.invulnerabilitySeconds - 1e-9);
    expect(firstVulnerable).toBeLessThan(cfg.player.dash.invulnerabilitySeconds + 1 / 60);
    expect(sim.player.x).toBeCloseTo(240, 9);
    expect(sim.weapons[0]?.magazine).toBe(3);
    expect(sim.weapons[0]?.reserve).toBe(7);
  });

  it('sem movimento usa a mira; sem carga é rejeitado sem efeito', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(112, 176);
    sim.setAim(112, 300);
    sim.queueAction('dash');
    sim.queueAction('dash');
    sim.step();
    expect(ofType(events, 'dashStarted')[0]?.to.y).toBeGreaterThan(176);
    expect(ofType(events, 'dashRejected')).toHaveLength(1);
    steps(sim, 20);
    sim.setDashCharges(0);
    sim.queueAction('dash');
    sim.step();
    expect(ofType(events, 'dashRejected')).toHaveLength(2);
  });

  it('cargas recarregam em sequência: gastos em t=0 e t≈0,18 voltam em 1,5 s e 3,0 s', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    sim.setPlayerPosition(300, 176);
    sim.input.moveX = 1;
    sim.queueAction('dash');
    sim.step();
    const t0 = sim.time;
    steps(sim, stepsFor(0.18));
    sim.input.moveX = -1;
    sim.queueAction('dash');
    sim.step();
    expect(sim.player.dashCharges).toBe(0);
    while (ofType(events, 'dashChargeRecovered').length < 2) sim.step();
    const rec = ofType(events, 'dashChargeRecovered').map((e) => e.tick / 60 - t0);
    expect(rec[0]).toBeCloseTo(1.5, 6);
    expect(rec[1]).toBeCloseTo(3.0, 6);
  });
});

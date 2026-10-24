import { describe, expect, it } from 'vitest';
import canos from '../../../assets/etapa2/medidas-canos.json';
import { initialAim, sectorCenterDeg } from '../../../src/game/core/aim';
import { dirFromDeg } from '../../../src/game/core/math';
import { shoulderOf, solveShot } from '../../../src/game/core/shotOrigin';
import type { WeaponId } from '../../../src/shared/contract';
import { ofType, recordEvents, steps, survivalCfg, survivalSim } from './helpers';

// Regressão D-019: referência da mira = ombro lógico (pés + (0, −25)), não os pés da fixture da Etapa 1.
const origin = survivalCfg.survival.shotOrigin;
if (!origin) throw new Error('Etapa 2 sem shotOrigin');
const WEAPONS: WeaponId[] = ['W001', 'W002', 'W003'];
const OPEN = { x: 300, y: 176 };

/** A − F lido direto do arquivo de arte (independente do carregador da config). */
function anchor(id: WeaponId, sector: number): { x: number; y: number } {
  const list = (canos.byWeapon as Record<string, Array<{ direction: number; poses: { disparo: Array<{ muzzleFromFeet: { x: number; y: number } }> } }>>)[id.toLowerCase()];
  const r = list?.find((k) => k.direction === sector);
  const m = r?.poses.disparo[0]?.muzzleFromFeet;
  if (!m) throw new Error(`sem anchor ${id} ${sector}`);
  return m;
}

describe('D-019: emissor puro', () => {
  const aimCfg = survivalCfg.aim;
  const feet = { x: 112, y: 176 };

  it('exemplo do spec (leste): S=(112,151); W001/W002/W003 nascem em (128|130|131, 154)', () => {
    expect(shoulderOf(feet, origin)).toEqual({ x: 112, y: 151 });
    const aim = initialAim(0, aimCfg);
    const xs = WEAPONS.map((weaponId) => {
      const sol = solveShot({ feet, cursor: { x: 400, y: 151 }, aim, weaponId }, origin, aimCfg);
      if (!sol.ok) throw new Error('anchor');
      expect(sol.muzzle.y).toBe(154);
      return sol.muzzle.x;
    });
    expect(xs).toEqual([128, 130, 131]);
  });

  it('cursor longe e à frente: direção M → cursor exata; cursor no ombro, curto ou atrás do cano: mira contínua mantida', () => {
    const aim = { angleDeg: 3, sector: 0 };
    const far = solveShot({ feet, cursor: { x: 500, y: 140 }, aim, weaponId: 'W001' }, origin, aimCfg);
    if (!far.ok) throw new Error('anchor');
    expect(far.usedCursor).toBe(true);
    expect(far.angleDeg).toBeCloseTo((Math.atan2(140 - 154, 500 - 128) * 180) / Math.PI + 360, 9);
    for (const cursor of [
      { x: 112, y: 151 }, // zero
      { x: 117, y: 151 }, // dentro do raio morto (8) centrado em S
      { x: 121, y: 151 }, // fora do raio morto, mas atrás do cano (128, 154)
    ]) {
      const sol = solveShot({ feet, cursor, aim, weaponId: 'W001' }, origin, aimCfg);
      expect(sol).toMatchObject({ ok: true, usedCursor: false, angleDeg: 3 });
    }
  });

  it('anchor ausente é erro explícito (sem fallback para pés + 16)', () => {
    const broken = { ...origin, muzzleFromFeet: { ...origin.muzzleFromFeet, W002: origin.muzzleFromFeet.W002.map((m, i) => (i === 4 ? null : m)) } };
    const sol = solveShot({ feet, cursor: { x: 112, y: 300 }, aim: { angleDeg: 90, sector: 4 }, weaponId: 'W002' }, broken, aimCfg);
    expect(sol).toEqual({ ok: false, reason: 'missing-anchor' });
  });
});

describe('D-019 na simulação: três armas × 16 rumos', () => {
  it('origem do evento = pés + anchor de disparo/f00; projétil nasce no cano e segue a direção do evento', () => {
    for (const [slot, weaponId] of WEAPONS.entries()) {
      for (let sector = 0; sector < 16; sector++) {
        const sim = survivalSim({ lab: true });
        const events = recordEvents(sim);
        sim.queueAction(`weapon-${slot + 1}` as 'weapon-1');
        sim.step();
        sim.setPlayerPosition(OPEN.x, OPEN.y);
        const s = shoulderOf(OPEN, origin);
        const dir = dirFromDeg(sectorCenterDeg(sector, 16));
        sim.setAim(s.x + dir.x * 200, s.y + dir.y * 200);
        expect(sim.player.aim.sector).toBe(sector);
        const a = anchor(weaponId, sector);
        expect(sim.snapshot().player.muzzle).toEqual({ x: OPEN.x + a.x, y: OPEN.y + a.y });
        sim.input.fire = true;
        sim.step();
        sim.input.fire = false;
        const shot = ofType(events, 'shotFired')[0];
        expect(shot, `${weaponId} d${sector}`).toBeDefined();
        expect(shot?.muzzle).toEqual({ x: OPEN.x + a.x, y: OPEN.y + a.y });
        // Mesma coordenada para render, varredura e alcance: posição − percorrido × direção = cano.
        const offsets = survivalCfg.weapons[weaponId].angleOffsetsDeg;
        const projectiles = sim.snapshot().projectiles;
        expect(projectiles).toHaveLength(offsets.length);
        projectiles.forEach((q, i) => {
          expect(q.angleDeg).toBeCloseTo((shot?.angleDeg ?? 0) + (offsets[i] ?? 0), 9);
          const d = dirFromDeg(q.angleDeg);
          expect(q.x - d.x * q.traveled).toBeCloseTo(OPEN.x + a.x, 6);
          expect(q.y - d.y * q.traveled).toBeCloseTo(OPEN.y + a.y, 6);
        });
      }
    }
  });

  it('cano dentro da parede: tiro rejeitado sem gastar carga', () => {
    for (const [slot, weaponId] of WEAPONS.entries()) {
      const sim = survivalSim({ lab: true });
      const events = recordEvents(sim);
      sim.queueAction(`weapon-${slot + 1}` as 'weapon-1');
      sim.step();
      // Colada à parede de cima (y < 32); mirando ao norte, o cano (y − 33…35) fica dentro dela.
      expect(sim.setPlayerPosition(300, 32 + survivalCfg.player.radius + 0.5)).toBe(true);
      const s = shoulderOf(sim.player, origin);
      sim.setAim(s.x, s.y - 200);
      const mag = sim.activeWeapon.magazine;
      sim.input.fire = true;
      steps(sim, 3);
      sim.input.fire = false;
      expect(ofType(events, 'shotBlockedByWall'), weaponId).toHaveLength(1);
      expect(ofType(events, 'shotFired')).toHaveLength(0);
      expect(sim.activeWeapon.magazine).toBe(mag);
    }
  });

  it('cobertura nos 16 rumos: o armário bloqueia; o E001 atrás dele nunca é atingido', () => {
    const cabinet = { x: 192, y: 224 };
    for (let sector = 0; sector < 16; sector++) {
      const sim = survivalSim({ lab: true });
      const events = recordEvents(sim);
      const dir = dirFromDeg(sectorCenterDeg(sector, 16));
      // P07 encostada no armário do lado oposto ao rumo; E001 imóvel do outro lado.
      let placed = false;
      for (let t = 30; t < 120 && !placed; t += 0.5) placed = sim.setPlayerPosition(cabinet.x - dir.x * t, cabinet.y - dir.y * t);
      expect(placed).toBe(true);
      let enemy: number | null = null;
      for (let t = 40; t < 120 && enemy === null; t += 1) enemy = sim.spawnTestEnemy(cabinet.x + dir.x * t, cabinet.y + dir.y * t, { frozen: true });
      expect(enemy).not.toBeNull();
      const e = sim.enemies.find((k) => k.id === enemy);
      sim.setAim(e?.x ?? 0, e?.y ?? 0);
      sim.input.fire = true;
      steps(sim, 60);
      sim.input.fire = false;
      steps(sim, 60);
      expect(ofType(events, 'enemyDamaged'), `d${sector}`).toHaveLength(0);
      expect(sim.snapshot().projectiles).toHaveLength(0);
    }
  });
});

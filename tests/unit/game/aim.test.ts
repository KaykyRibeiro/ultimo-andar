import { describe, expect, it } from 'vitest';
import { initialAim, nearestSector, resolveSector, sectorCenterDeg, updateAim, type AimState } from '../../../src/game/core/aim';
import { dirFromDeg } from '../../../src/game/core/math';
import { cfg, labSim, ofType, recordEvents } from './helpers';

const aim = cfg.aim;
const feet = { x: 100, y: 100 };
const cursorAt = (deg: number, distance = 100) => {
  const d = dirFromDeg(deg);
  return { x: feet.x + d.x * distance, y: feet.y + d.y * distance };
};

describe('mira: 16 setores', () => {
  it('usa 16 setores de 22,5° com leste = 0 e sentido horário', () => {
    expect(aim.sectorCount).toBe(16);
    for (let k = 0; k < 16; k++) {
      const center = sectorCenterDeg(k, 16);
      expect(center).toBeCloseTo(k * 22.5, 9);
      expect(nearestSector(center, 16)).toBe(k);
      expect(nearestSector(center + 11.2, 16)).toBe(k);
      expect(nearestSector(center - 11.2 + 360, 16)).toBe(k);
    }
  });

  it('cada um dos 16 rumos do cursor seleciona o setor correspondente a partir de qualquer histórico', () => {
    for (let k = 0; k < 16; k++) {
      for (let prev = 0; prev < 16; prev++) {
        const state: AimState = { angleDeg: sectorCenterDeg(prev, 16), sector: prev };
        const next = updateAim(state, feet, cursorAt(k * 22.5), aim);
        // Do centro de um setor até o centro de outro: a histerese só retém o setor vizinho além de 13,25°.
        expect(next.sector).toBe(k);
      }
    }
  });

  it('sem histórico, empate exato vai para o sentido horário', () => {
    expect(nearestSector(11.25, 16)).toBe(1);
    expect(nearestSector(348.75, 16)).toBe(0);
    expect(resolveSector(null, 33.75, aim)).toBe(2);
  });

  it('ângulo inicial proposto é leste, setor 0', () => {
    expect(initialAim(aim.initialAngleDegrees, aim)).toEqual({ angleDeg: 0, sector: 0 });
  });
});

describe('mira: histerese de 2°', () => {
  it('partindo de leste, retém o setor 0 até 13,25° inclusive e muda logo acima', () => {
    expect(resolveSector(0, 13.25, aim)).toBe(0);
    expect(resolveSector(0, 13.26, aim)).toBe(1);
  });

  it('no retorno, retém o setor 1 até 9,25° inclusive e muda abaixo', () => {
    expect(resolveSector(1, 9.25, aim)).toBe(1);
    expect(resolveSector(1, 9.24, aim)).toBe(0);
  });

  it('trata a passagem 359° → 0° com diferença circular', () => {
    expect(resolveSector(0, 359, aim)).toBe(0);
    expect(resolveSector(0, 346.75, aim)).toBe(0);
    expect(resolveSector(0, 346.74, aim)).toBe(15);
    expect(resolveSector(15, 0.5, aim)).toBe(0);
    expect(resolveSector(15, 350.75, aim)).toBe(15);
  });

  it('salto grande escolhe diretamente o setor mais próximo', () => {
    expect(resolveSector(0, 90, aim)).toBe(4);
    expect(resolveSector(3, 271, aim)).toBe(12);
  });

  it('o ângulo contínuo atualiza mesmo quando a pose fica retida', () => {
    const s0: AimState = { angleDeg: 0, sector: 0 };
    const s1 = updateAim(s0, feet, cursorAt(13), aim);
    expect(s1.sector).toBe(0);
    expect(s1.angleDeg).toBeCloseTo(13, 9);
  });

  it('o projétil segue o ângulo contínuo enquanto a pose é retida por histerese', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const p = sim.player;
    const d = dirFromDeg(12.5);
    sim.setAim(p.x + d.x * 100, p.y + d.y * 100);
    expect(sim.player.aim.sector).toBe(0);
    sim.input.fire = true;
    sim.step();
    const shot = ofType(events, 'shotFired')[0];
    expect(shot?.angleDeg).toBeCloseTo(12.5, 9);
    const proj = sim.snapshot().projectiles[0];
    expect(proj?.angleDeg).toBeCloseTo(12.5, 9);
  });
});

describe('mira: raio morto de 8', () => {
  it('cursor a exatamente 8 dos pés preserva ângulo e setor', () => {
    const state: AimState = { angleDeg: 45, sector: 2 };
    const next = updateAim(state, feet, { x: feet.x - 8, y: feet.y }, aim);
    expect(next).toBe(state);
  });

  it('cursor sobre os pés preserva a última mira válida', () => {
    const state: AimState = { angleDeg: 200, sector: 9 };
    expect(updateAim(state, feet, { ...feet }, aim)).toBe(state);
  });

  it('além de 8 volta a atualizar', () => {
    const state: AimState = { angleDeg: 45, sector: 2 };
    const next = updateAim(state, feet, { x: feet.x - 8.01, y: feet.y }, aim);
    expect(next.angleDeg).toBeCloseTo(180, 9);
    expect(next.sector).toBe(8);
  });

  it('na simulação, tiro com cursor no raio morto usa a última mira válida', () => {
    const sim = labSim();
    const events = recordEvents(sim);
    const p = sim.player;
    sim.setAim(p.x, p.y + 50); // sul
    sim.setAim(p.x + 3, p.y - 3); // dentro do raio morto
    sim.input.fire = true;
    sim.step();
    expect(ofType(events, 'shotFired')[0]?.angleDeg).toBeCloseTo(90, 9);
    expect(sim.player.aim.sector).toBe(4);
  });
});

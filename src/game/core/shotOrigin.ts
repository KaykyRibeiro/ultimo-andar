// D-019 (proposta D-014 adotada pelo gerente; design/etapa2/spec-sobrevivencia.md, "D-014").
// Emissor puro: consome os anchors pré-carregados de assets/etapa2/medidas-canos.json, sem Phaser.
//   P = pés; S = P + ombro (0, −25); M = P + (bocaArma(disparo/f00) − pivô), sem girar o deslocamento.
//   Mira contínua U, raio morto e setor medidos a partir de S (aim.ts). A direção do projétil é M → cursor
//   quando o cursor está fora do raio morto e essa direção fica a <= meio setor + histerese do centro da pose;
//   senão U (cursor curto ou atrás do cano não produz tiro para trás).
import type { Vec2, WeaponId } from '../../shared/contract';
import type { ShotOriginConfig } from '../config';
import { sectorCenterDeg, type AimConfig, type AimState } from './aim';
import { angleDiffDeg, angleOf } from './math';

const LIMIT_EPS = 1e-9;

export function shoulderOf(feet: Vec2, origin: ShotOriginConfig): Vec2 {
  return { x: feet.x + origin.shoulderOffset.x, y: feet.y + origin.shoulderOffset.y };
}

export type ShotSolution =
  | { ok: true; muzzle: Vec2; angleDeg: number; usedCursor: boolean }
  | { ok: false; reason: 'missing-anchor' };

export interface ShotInput {
  feet: Vec2;
  cursor: Vec2;
  aim: AimState;
  weaponId: WeaponId;
}

export function solveShot(input: ShotInput, origin: ShotOriginConfig, aimCfg: AimConfig): ShotSolution {
  const off = origin.muzzleFromFeet[input.weaponId][input.aim.sector];
  if (!off) return { ok: false, reason: 'missing-anchor' };
  const muzzle = { x: input.feet.x + off.x, y: input.feet.y + off.y };
  const s = shoulderOf(input.feet, origin);
  const cx = input.cursor.x - s.x;
  const cy = input.cursor.y - s.y;
  if (cx * cx + cy * cy > aimCfg.deadZoneRadius * aimCfg.deadZoneRadius) {
    const dx = input.cursor.x - muzzle.x;
    const dy = input.cursor.y - muzzle.y;
    if (dx !== 0 || dy !== 0) {
      const d = angleOf(dx, dy);
      const limit = 180 / aimCfg.sectorCount + aimCfg.hysteresisDegrees;
      if (Math.abs(angleDiffDeg(d, sectorCenterDeg(input.aim.sector, aimCfg.sectorCount))) <= limit + LIMIT_EPS) {
        return { ok: true, muzzle, angleDeg: d, usedCursor: true };
      }
    }
  }
  return { ok: true, muzzle, angleDeg: input.aim.angleDeg, usedCursor: false };
}

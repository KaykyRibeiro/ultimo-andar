// Mira 360°: ângulo contínuo para o projétil e setor discreto (com histerese) para a pose do tronco.
import type { Vec2 } from '../../shared/contract';
import { angleDiffDeg, angleOf, nearestDirection } from './math';

export interface AimConfig {
  sectorCount: number;
  hysteresisDegrees: number;
  deadZoneRadius: number;
}

export interface AimState {
  /** Ângulo contínuo em graus [0, 360). */
  angleDeg: number;
  /** Setor da pose, 0…sectorCount−1. */
  sector: number;
}

const HYSTERESIS_EPS = 1e-9;

export function sectorCenterDeg(sector: number, sectorCount: number): number {
  return (sector * 360) / sectorCount;
}

/** Setor mais próximo sem histórico; empate exato vai para o sentido horário. */
export function nearestSector(angleDeg: number, sectorCount: number): number {
  return nearestDirection(angleDeg, sectorCount);
}

/**
 * Mantém o setor anterior enquanto |diferença circular para seu centro| <= meio setor + histerese
 * (limite inclusivo); ultrapassado, salta direto para o setor mais próximo.
 */
export function resolveSector(previous: number | null, angleDeg: number, cfg: AimConfig): number {
  if (previous === null) return nearestSector(angleDeg, cfg.sectorCount);
  const half = 180 / cfg.sectorCount;
  const diff = Math.abs(angleDiffDeg(angleDeg, sectorCenterDeg(previous, cfg.sectorCount)));
  if (diff <= half + cfg.hysteresisDegrees + HYSTERESIS_EPS) return previous;
  return nearestSector(angleDeg, cfg.sectorCount);
}

export function initialAim(angleDeg: number, cfg: AimConfig): AimState {
  return { angleDeg, sector: resolveSector(null, angleDeg, cfg) };
}

/**
 * Cursor a distância <= deadZoneRadius dos pés preserva ângulo e setor (inclusivo).
 * Fora do raio, o ângulo contínuo atualiza imediatamente e o setor passa pela histerese.
 */
export function updateAim(state: AimState, feet: Vec2, cursor: Vec2, cfg: AimConfig): AimState {
  const dx = cursor.x - feet.x;
  const dy = cursor.y - feet.y;
  if (dx * dx + dy * dy <= cfg.deadZoneRadius * cfg.deadZoneRadius) return state;
  const angleDeg = angleOf(dx, dy);
  return { angleDeg, sector: resolveSector(state.sector, angleDeg, cfg) };
}

/** Rumo das pernas (8): pelo deslocamento; parado, segue o rumo mais próximo da mira. */
export function legsDirection(moveX: number, moveY: number, aimAngleDeg: number, count: number): number {
  if (moveX === 0 && moveY === 0) return nearestDirection(aimAngleDeg, count);
  return nearestDirection(angleOf(moveX, moveY), count);
}

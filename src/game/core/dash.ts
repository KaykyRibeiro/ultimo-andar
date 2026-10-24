// Destino do dash: varredura do círculo dos pés por todo o trajeto (não só o destino).
import type { Vec2 } from '../../shared/contract';
import type { SolidTag } from '../config';
import { sweepCircleStatic, type Arena, type Body } from './arena';
import { lineCircle, lineRoundedRect, type Interval } from './geometry';

export interface DashQuery {
  arena: Arena;
  start: Vec2;
  /** Direção unitária. */
  dir: Vec2;
  distance: number;
  radius: number;
  clearance: number;
  hardBlockTags: ReadonlySet<SolidTag>;
  passThroughTags: ReadonlySet<SolidTag>;
  /** Corpos atravessáveis durante o trajeto, mas onde não se pode terminar (E001 materializados). */
  passThroughBodies: readonly Body[];
}

export interface DashResult {
  end: Vec2;
  travel: number;
  /** Bloqueador absoluto (parede, porta, borda, fosso) encurtou o trajeto. */
  hardLimited: boolean;
  /** O ponto nominal caía em phaseable/corpo e foi recuado para o ponto livre anterior. */
  passThroughAdjusted: boolean;
}

/**
 * 1. Limite = antes do primeiro bloqueador absoluto (raio + clearance), ou o alcance.
 * 2. Dentro de [0, limite], escolher o ponto mais distante cujo círculo não penetra phaseable/corpo.
 *    Se o ponto cair num objeto atravessável sem saída livre até o limite, parar antes de entrar nele.
 * Nunca procura aterrissagem além de parede/fosso.
 */
export function computeDash(q: DashQuery): DashResult {
  const { start, dir, distance, radius, clearance } = q;
  const hard = sweepCircleStatic(q.arena, start.x, start.y, dir.x * distance, dir.y * distance, radius, q.hardBlockTags);
  const limit = hard ? Math.max(0, hard.t * distance - clearance) : distance;

  // Intervalos em unidades de mundo ao longo do raio (dir unitária).
  const blocked: Interval[] = [];
  for (const c of q.arena.colliders) {
    if (!q.passThroughTags.has(c.tag)) continue;
    const iv = lineRoundedRect(start.x, start.y, dir.x, dir.y, c.rect, radius);
    if (iv) blocked.push(iv);
  }
  for (const b of q.passThroughBodies) {
    const iv = lineCircle(start.x, start.y, dir.x, dir.y, b.x, b.y, radius + b.r);
    if (iv) blocked.push(iv);
  }

  let s = limit;
  let adjusted = false;
  for (let guard = 0; guard <= blocked.length; guard++) {
    let moved = false;
    for (const iv of blocked) {
      if (s > iv.t0 && s < iv.t1) {
        s = iv.t0 - clearance;
        moved = true;
        adjusted = true;
      }
    }
    if (!moved) break;
  }
  if (s < 0) s = 0;
  return {
    end: { x: start.x + dir.x * s, y: start.y + dir.y * s },
    travel: s,
    hardLimited: hard !== null,
    passThroughAdjusted: adjusted,
  };
}

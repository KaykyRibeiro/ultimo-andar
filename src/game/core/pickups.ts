// Consultas puras da Etapa 2: alvo de E, espalhamento das caixas e crescimento dos pools de pickups.
import type { Vec2 } from '../../shared/contract';
import type { SolidTag } from '../config';
import { circleBlockedStatic, isWalkableTile, segmentBlocked, tileCenter, tileOf, type Arena } from './arena';
import { DEG_TO_RAD } from './math';

/** Etapa 3 acrescenta recipiente de arma, terminal de energia, porta e retorno (spec-ciclo.md, "Objetivos…"). */
export type InteractionKind = 'weapon' | 'crate' | 'container' | 'terminal' | 'door' | 'return';

/** Desempate de E por tipo no empate exato de distância. */
const KIND_ORDER: Readonly<Record<InteractionKind, number>> = { weapon: 0, crate: 1, container: 2, terminal: 3, door: 4, return: 5 };

export interface InteractionCandidate {
  kind: InteractionKind;
  /** instanceId da arma ou da caixa; ID do recipiente/terminal/porta/retorno. */
  id: string;
  pickupId: string | null;
  x: number;
  y: number;
  distance: number;
}

/** Distância crescente; empate exato: arma, caixa, recipiente, terminal, porta, retorno; depois ID em ordem lexicográfica. */
export function compareCandidates(a: InteractionCandidate, b: InteractionCandidate): number {
  if (a.distance !== b.distance) return a.distance - b.distance;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Alcance inclusivo e segmento pés → item livre das etiquetas de coleta (inclui phaseable e fosso). */
export function reachable(arena: Arena, from: Vec2, to: Vec2, radius: number, tags: ReadonlySet<SolidTag>): number | null {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if (d > radius + 1e-9) return null;
  if (segmentBlocked(arena, from.x, from.y, to.x, to.y, tags)) return null;
  return d;
}

/** Tiles de chão (caminháveis) conectados ao tile do ponto. */
export function floorComponent(arena: Arena, from: Vec2): Set<number> {
  const w = arena.widthTiles;
  const start = tileOf(arena, from.x, from.y);
  const out = new Set<number>();
  if (!isWalkableTile(arena, start.tx, start.ty)) return out;
  const queue = [start.ty * w + start.tx];
  out.add(queue[0] as number);
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head] as number;
    const tx = idx % w;
    const ty = (idx - tx) / w;
    for (const [nx, ny] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const x = tx + nx;
      const y = ty + ny;
      if (!isWalkableTile(arena, x, y)) continue;
      const n = y * w + x;
      if (out.has(n)) continue;
      out.add(n);
      queue.push(n);
    }
  }
  return out;
}

/**
 * Pontos das cápsulas de uma caixa: círculo de raio r nos ângulos dados, colocação instantânea.
 * Ponto em sólido/fosso, fora da componente de chão da caixa ou separado dela por cobertura vai para o ponto
 * livre alcançável mais próximo do ponto desejado (centros de tile da componente e o próprio centro da caixa),
 * desempate por menor y e depois x. Vários pickups podem compartilhar um ponto; nunca há perda.
 */
export function scatterPoints(arena: Arena, center: Vec2, radius: number, anglesDeg: readonly number[], tags: ReadonlySet<SolidTag>): Vec2[] {
  const component = floorComponent(arena, center);
  const w = arena.widthTiles;
  const valid = (p: Vec2): boolean => {
    const t = tileOf(arena, p.x, p.y);
    if (!component.has(t.ty * w + t.tx)) return false;
    if (circleBlockedStatic(arena, p.x, p.y, 0, tags)) return false;
    return !segmentBlocked(arena, center.x, center.y, p.x, p.y, tags);
  };
  let fallback: Vec2[] | null = null;
  const options = (): Vec2[] => {
    if (fallback) return fallback;
    fallback = [{ x: center.x, y: center.y }];
    for (const idx of component) {
      const tx = idx % w;
      const c = tileCenter(arena, tx, (idx - tx) / w);
      if (valid(c)) fallback.push(c);
    }
    return fallback;
  };
  return anglesDeg.map((deg) => {
    const p = { x: center.x + Math.cos(deg * DEG_TO_RAD) * radius, y: center.y + Math.sin(deg * DEG_TO_RAD) * radius };
    if (valid(p)) return p;
    let best: Vec2 = { x: center.x, y: center.y };
    let bestD = Infinity;
    for (const c of options()) {
      const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      if (d < bestD || (d === bestD && (c.y < best.y || (c.y === best.y && c.x < best.x)))) {
        bestD = d;
        best = c;
      }
    }
    return { x: best.x, y: best.y };
  });
}

/** Capacidade após crescer por fator até caber `needed` registros (sem teto). */
export function grownCapacity(capacity: number, needed: number, factor: number): number {
  let cap = Math.max(1, capacity);
  const f = Math.max(2, factor);
  while (cap < needed) cap *= f;
  return cap;
}

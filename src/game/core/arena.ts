// Arena fixa: colisores estáticos em unidades de mundo e consultas de varredura/movimento.
import type { Vec2 } from '../../shared/contract';
import type { GameConfig, SolidTag, TileRect } from '../config';
import { circleOverlapsRect, lineCircle, lineRoundedRect, segmentHit, type Rect } from './geometry';

export interface StaticCollider {
  id: string;
  tag: SolidTag;
  rect: Rect;
}

export interface SpawnPoint {
  id: string;
  x: number;
  y: number;
}

export interface Arena {
  tileSize: number;
  widthTiles: number;
  heightTiles: number;
  width: number;
  height: number;
  colliders: StaticCollider[];
  /** Por tile (linha a linha): true se o tile não tem sólido de caminhada. */
  walkable: boolean[];
  playerSpawn: Vec2;
  spawnPoints: SpawnPoint[];
  /** Retângulos de desenho por tipo, em unidades de mundo. */
  visuals: Array<{ id: string; kind: 'wall' | 'phaseable' | 'void' | 'column'; rect: Rect }>;
}

/** Corpo circular dinâmico (pés de P07 ou de E001). */
export interface Body {
  id: number;
  x: number;
  y: number;
  r: number;
}

const BOUNDARY_THICKNESS = 1000;

export function buildArena(cfg: GameConfig): Arena {
  const a = cfg.arena;
  const ts = a.tileSize;
  const width = a.widthTiles * ts;
  const height = a.heightTiles * ts;
  const toRect = (r: TileRect): Rect => ({ x: r.x * ts, y: r.y * ts, w: r.width * ts, h: r.height * ts });
  const colliders: StaticCollider[] = [];
  const visuals: Arena['visuals'] = [];
  for (const r of a.structuralWalls) {
    colliders.push({ id: r.id, tag: 'structural_wall', rect: toRect(r) });
    visuals.push({ id: r.id, kind: 'wall', rect: toRect(r) });
  }
  for (const r of a.phaseableObjects) {
    colliders.push({ id: r.id, tag: 'phaseable', rect: toRect(r) });
    visuals.push({ id: r.id, kind: 'phaseable', rect: toRect(r) });
  }
  for (const r of a.voids) {
    colliders.push({ id: r.id, tag: 'void', rect: toRect(r) });
    visuals.push({ id: r.id, kind: 'void', rect: toRect(r) });
  }
  const t = BOUNDARY_THICKNESS;
  colliders.push(
    { id: 'boundary-top', tag: 'arena_boundary', rect: { x: -t, y: -t, w: width + 2 * t, h: t } },
    { id: 'boundary-bottom', tag: 'arena_boundary', rect: { x: -t, y: height, w: width + 2 * t, h: t } },
    { id: 'boundary-left', tag: 'arena_boundary', rect: { x: -t, y: 0, w: t, h: height } },
    { id: 'boundary-right', tag: 'arena_boundary', rect: { x: width, y: 0, w: t, h: height } },
  );

  const walkable: boolean[] = [];
  for (let ty = 0; ty < a.heightTiles; ty++) {
    for (let tx = 0; tx < a.widthTiles; tx++) {
      const cx = (tx + 0.5) * ts;
      const cy = (ty + 0.5) * ts;
      walkable.push(!colliders.some((c) => cfg.combat.movementSolidTags.has(c.tag) && circleOverlapsRect(cx, cy, 0, c.rect)));
    }
  }

  return {
    tileSize: ts,
    widthTiles: a.widthTiles,
    heightTiles: a.heightTiles,
    width,
    height,
    colliders,
    walkable,
    playerSpawn: { x: a.playerSpawn.x * ts, y: a.playerSpawn.y * ts },
    spawnPoints: a.enemySpawnPoints.map((s) => ({ id: s.id, x: s.x * ts, y: s.y * ts })),
    visuals,
  };
}

export interface StaticSweepHit {
  t: number;
  startedInside: boolean;
  collider: StaticCollider;
}

/** Primeiro contato do círculo varrido p → p + d contra colliders com as etiquetas dadas. */
export function sweepCircleStatic(
  arena: Arena,
  px: number,
  py: number,
  dx: number,
  dy: number,
  r: number,
  tags: ReadonlySet<SolidTag>,
): StaticSweepHit | null {
  let best: StaticSweepHit | null = null;
  for (const c of arena.colliders) {
    if (!tags.has(c.tag)) continue;
    const hit = segmentHit(lineRoundedRect(px, py, dx, dy, c.rect, r));
    if (hit && (!best || hit.t < best.t)) best = { t: hit.t, startedInside: hit.startedInside, collider: c };
  }
  return best;
}

/** Segmento (ou círculo varrido, se r > 0) bloqueado por algum collider das etiquetas. */
export function segmentBlocked(
  arena: Arena,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  tags: ReadonlySet<SolidTag>,
  r = 0,
): boolean {
  return sweepCircleStatic(arena, ax, ay, bx - ax, by - ay, r, tags) !== null;
}

export function circleBlockedStatic(arena: Arena, x: number, y: number, r: number, tags: ReadonlySet<SolidTag>): boolean {
  return arena.colliders.some((c) => tags.has(c.tag) && circleOverlapsRect(x, y, r, c.rect));
}

/**
 * Move um círculo com deslizamento por eixo (x depois y), parando clearance antes do primeiro
 * contato. Sólidos que o início já penetra são ignorados para permitir separação.
 */
export function moveCircle(
  arena: Arena,
  pos: Vec2,
  dx: number,
  dy: number,
  r: number,
  tags: ReadonlySet<SolidTag>,
  bodies: readonly Body[],
  selfId: number,
  clearance: number,
): Vec2 {
  const afterX = moveAxis(arena, pos.x, pos.y, dx, 0, r, tags, bodies, selfId, clearance);
  return moveAxis(arena, afterX.x, afterX.y, 0, dy, r, tags, bodies, selfId, clearance);
}

function moveAxis(
  arena: Arena,
  px: number,
  py: number,
  dx: number,
  dy: number,
  r: number,
  tags: ReadonlySet<SolidTag>,
  bodies: readonly Body[],
  selfId: number,
  clearance: number,
): Vec2 {
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: px, y: py };
  let t = 1;
  for (const c of arena.colliders) {
    if (!tags.has(c.tag)) continue;
    const hit = segmentHit(lineRoundedRect(px, py, dx, dy, c.rect, r));
    if (hit && !hit.startedInside && hit.t < t) t = hit.t;
  }
  for (const b of bodies) {
    if (b.id === selfId) continue;
    const hit = segmentHit(lineCircle(px, py, dx, dy, b.x, b.y, r + b.r));
    if (hit && !hit.startedInside && hit.t < t) t = hit.t;
  }
  if (t >= 1) return { x: px + dx, y: py + dy };
  const travel = Math.max(0, t * len - clearance);
  return { x: px + (dx / len) * travel, y: py + (dy / len) * travel };
}

export function tileOf(arena: Arena, x: number, y: number): { tx: number; ty: number } {
  return { tx: Math.floor(x / arena.tileSize), ty: Math.floor(y / arena.tileSize) };
}

export function isWalkableTile(arena: Arena, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= arena.widthTiles || ty >= arena.heightTiles) return false;
  return arena.walkable[ty * arena.widthTiles + tx] === true;
}

export function tileCenter(arena: Arena, tx: number, ty: number): Vec2 {
  return { x: (tx + 0.5) * arena.tileSize, y: (ty + 0.5) * arena.tileSize };
}

// Vizinhos ortogonais com desempate norte/leste/sul/oeste (spec, E001).
const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** Caminho em tiles (BFS) de from até to, sem incluir o tile inicial. Vazio se inalcançável. */
export function findTilePath(arena: Arena, from: Vec2, to: Vec2): Array<{ tx: number; ty: number }> {
  const start = tileOf(arena, from.x, from.y);
  const goal = tileOf(arena, to.x, to.y);
  const w = arena.widthTiles;
  const startIdx = start.ty * w + start.tx;
  const goalIdx = goal.ty * w + goal.tx;
  if (startIdx === goalIdx || !isWalkableTile(arena, goal.tx, goal.ty)) return [];
  const prev = new Int32Array(w * arena.heightTiles).fill(-2);
  prev[startIdx] = -1;
  const queue: number[] = [startIdx];
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head] as number;
    if (idx === goalIdx) break;
    const tx = idx % w;
    const ty = (idx - tx) / w;
    for (const [nx, ny] of NEIGHBORS) {
      const x = tx + nx;
      const y = ty + ny;
      if (!isWalkableTile(arena, x, y)) continue;
      const n = y * w + x;
      if (prev[n] !== -2) continue;
      prev[n] = idx;
      queue.push(n);
    }
  }
  if (prev[goalIdx] === -2) return [];
  const path: Array<{ tx: number; ty: number }> = [];
  for (let idx = goalIdx; idx !== startIdx && idx >= 0; idx = prev[idx] as number) {
    path.push({ tx: idx % w, ty: Math.floor(idx / w) });
  }
  return path.reverse();
}

/** Ponto alcançável mais próximo cujo círculo de raio r está livre das etiquetas (centro de tile). */
export function nearestFreePoint(arena: Arena, x: number, y: number, r: number, tags: ReadonlySet<SolidTag>): Vec2 | null {
  if (!circleBlockedStatic(arena, x, y, r, tags)) return { x, y };
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (let ty = 0; ty < arena.heightTiles; ty++) {
    for (let tx = 0; tx < arena.widthTiles; tx++) {
      if (!isWalkableTile(arena, tx, ty)) continue;
      const c = tileCenter(arena, tx, ty);
      if (circleBlockedStatic(arena, c.x, c.y, r, tags)) continue;
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
  }
  return best;
}

/**
 * Caminho em tiles para um corpo de raio r (Etapa 3: B001 r24): só centros de tile onde o círculo cabe.
 * O tile inicial entra mesmo se apertado (o corpo já está lá). Vazio se inalcançável.
 */
export function findClearancePath(arena: Arena, from: Vec2, to: Vec2, r: number, tags: ReadonlySet<SolidTag>): Array<{ tx: number; ty: number }> {
  const w = arena.widthTiles;
  const h = arena.heightTiles;
  const fits = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
    const c = tileCenter(arena, tx, ty);
    return !circleBlockedStatic(arena, c.x, c.y, r, tags);
  };
  const start = tileOf(arena, from.x, from.y);
  const startIdx = start.ty * w + start.tx;
  // Alvo: o tile livre mais próximo do destino (o destino pode estar junto a uma parede).
  let goalIdx = -1;
  let best = Infinity;
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      if (!fits(tx, ty)) continue;
      const c = tileCenter(arena, tx, ty);
      const d = (c.x - to.x) ** 2 + (c.y - to.y) ** 2;
      if (d < best) {
        best = d;
        goalIdx = ty * w + tx;
      }
    }
  }
  if (goalIdx < 0 || goalIdx === startIdx) return [];
  const prev = new Int32Array(w * h).fill(-2);
  prev[startIdx] = -1;
  const queue: number[] = [startIdx];
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head] as number;
    if (idx === goalIdx) break;
    const tx = idx % w;
    const ty = (idx - tx) / w;
    for (const [nx, ny] of NEIGHBORS) {
      const x = tx + nx;
      const y = ty + ny;
      if (!fits(x, y)) continue;
      const n = y * w + x;
      if (prev[n] !== -2) continue;
      prev[n] = idx;
      queue.push(n);
    }
  }
  if (prev[goalIdx] === -2) return [];
  const path: Array<{ tx: number; ty: number }> = [];
  for (let idx = goalIdx; idx !== startIdx && idx >= 0; idx = prev[idx] as number) path.push({ tx: idx % w, ty: Math.floor(idx / w) });
  return path.reverse();
}

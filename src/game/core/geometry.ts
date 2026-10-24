// Primitivas de colisão contínua em 2D. Retas paramétricas P(t) = p + t·d.
// Interiores são abertos: encostar (tangência) não conta como penetração.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Interval {
  t0: number;
  t1: number;
}

/** Intervalo de t em que a reta está no interior aberto do AABB. */
export function lineAabb(
  px: number,
  py: number,
  dx: number,
  dy: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): Interval | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  if (dx === 0) {
    if (px <= minX || px >= maxX) return null;
  } else {
    let a = (minX - px) / dx;
    let b = (maxX - px) / dx;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  if (dy === 0) {
    if (py <= minY || py >= maxY) return null;
  } else {
    let a = (minY - py) / dy;
    let b = (maxY - py) / dy;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t0 < t1 ? { t0, t1 } : null;
}

/** Intervalo de t em que a reta está no interior aberto do círculo. */
export function lineCircle(px: number, py: number, dx: number, dy: number, cx: number, cy: number, r: number): Interval | null {
  const fx = px - cx;
  const fy = py - cy;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - r * r;
  if (a === 0) return c < 0 ? { t0: -Infinity, t1: Infinity } : null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc <= 0) return null;
  const sq = Math.sqrt(disc);
  return { t0: (-b - sq) / (2 * a), t1: (-b + sq) / (2 * a) };
}

/**
 * Intervalo em que um círculo de raio r centrado na reta penetra o retângulo, isto é,
 * a reta contra a soma de Minkowski (retângulo arredondado). A soma é convexa, logo a
 * união dos componentes (duas faixas + quatro cantos) é um único intervalo.
 */
export function lineRoundedRect(px: number, py: number, dx: number, dy: number, rect: Rect, r: number): Interval | null {
  const x0 = rect.x;
  const y0 = rect.y;
  const x1 = rect.x + rect.w;
  const y1 = rect.y + rect.h;
  if (r <= 0) return lineAabb(px, py, dx, dy, x0, y0, x1, y1);
  let t0 = Infinity;
  let t1 = -Infinity;
  const parts = [
    lineAabb(px, py, dx, dy, x0 - r, y0, x1 + r, y1),
    lineAabb(px, py, dx, dy, x0, y0 - r, x1, y1 + r),
    lineCircle(px, py, dx, dy, x0, y0, r),
    lineCircle(px, py, dx, dy, x1, y0, r),
    lineCircle(px, py, dx, dy, x0, y1, r),
    lineCircle(px, py, dx, dy, x1, y1, r),
  ];
  for (const iv of parts) {
    if (!iv) continue;
    if (iv.t0 < t0) t0 = iv.t0;
    if (iv.t1 > t1) t1 = iv.t1;
  }
  return t0 < t1 ? { t0, t1 } : null;
}

export interface SegmentHit {
  /** Fração do segmento [0, 1] no primeiro contato. */
  t: number;
  /** O início do segmento já estava em penetração. */
  startedInside: boolean;
}

/** Converte o intervalo da reta no primeiro contato dentro do segmento t ∈ [0, 1]. */
export function segmentHit(iv: Interval | null): SegmentHit | null {
  if (!iv) return null;
  if (iv.t1 <= 0 || iv.t0 >= 1) return null;
  return iv.t0 < 0 ? { t: 0, startedInside: true } : { t: iv.t0, startedInside: false };
}

export function circleOverlapsRect(cx: number, cy: number, r: number, rect: Rect): boolean {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  if (r <= 0) return cx > rect.x && cx < rect.x + rect.w && cy > rect.y && cy < rect.y + rect.h;
  return dx * dx + dy * dy < r * r;
}

export function circlesOverlap(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const r = ar + br;
  return dx * dx + dy * dy < r * r;
}

/** Ponto em retângulo semiaberto [x, x+w) × [y, y+h). */
export function pointInRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

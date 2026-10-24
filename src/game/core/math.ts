import type { Vec2 } from '../../shared/contract';

export const DEG_TO_RAD = Math.PI / 180;

/** Tolerância para comparar relógios da simulação (acúmulo de 1/60 em ponto flutuante). */
export const TIME_EPS = 1e-7;

/** Normaliza para [0, 360). */
export function normalizeDeg(deg: number): number {
  const r = deg % 360;
  const n = r < 0 ? r + 360 : r;
  return n === 360 || Object.is(n, -0) ? 0 : n;
}

/** Menor diferença angular circular a − b, em (−180, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = normalizeDeg(a - b);
  if (d > 180) d -= 360;
  return d;
}

/** Ângulo do vetor em graus: 0 = leste, positivo no sentido horário (y para baixo). */
export function angleOf(dx: number, dy: number): number {
  return normalizeDeg(Math.atan2(dy, dx) / DEG_TO_RAD);
}

export function dirFromDeg(deg: number): Vec2 {
  const r = deg * DEG_TO_RAD;
  return { x: Math.cos(r), y: Math.sin(r) };
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(distSq(ax, ay, bx, by));
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Rumo discreto mais próximo (0…count−1) de um ângulo; empate vai para o sentido horário. */
export function nearestDirection(deg: number, count: number): number {
  const size = 360 / count;
  return Math.floor(normalizeDeg(deg) / size + 0.5) % count;
}

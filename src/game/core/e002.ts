// IA de E002 (Morcego de Duto) como máquina de estados pura (spec-ciclo.md, "E002 — Morcego de Duto").
// SPAWN_WARNING e DEAD ficam com a simulação. Trajetória do mergulho anunciada e fixa: sem homing nem teleporte.
import type { Vec2 } from '../../shared/contract';
import type { RunData } from '../config';
import type { AttackOutcome, Enemy } from './enemy';
import { angleOf, dist, nearestDirection, normalize, TIME_EPS } from './math';

export type E002Config = RunData['enemyE002'];

export interface E002Context {
  time: number;
  dt: number;
  cfg: E002Config;
  player: { x: number; y: number; r: number; alive: boolean };
  canSee(enemy: Enemy): boolean;
  waypoint(enemy: Enemy, target: Vec2): Vec2;
  move(enemy: Enemy, dx: number, dy: number): void;
  /** Alcance do mergulho: para antes do primeiro sólido de diveBlockedBy (corpos não param a passagem). */
  resolveDiveReach(enemy: Enemy, origin: Vec2, dir: Vec2, distance: number): Vec2;
  /** Pouso: o ponto mais distante do trecho origem → alcance que não sobrepõe corpo. */
  resolveLanding(enemy: Enemy, origin: Vec2, reach: Vec2): Vec2;
  /** Testa o trecho varrido a → b (círculo do morcego) contra P07. 'miss' mantém o teste disponível. */
  diveHit(enemy: Enemy, a: Vec2, b: Vec2): AttackOutcome;
  /** Ponto final ainda livre de corpos agora (senão o mergulho termina no ponto anterior). */
  landingFree(enemy: Enemy, p: Vec2): boolean;
  nextAttackId(): number;
  onTelegraph(enemy: Enemy): void;
}

function enter(e: Enemy, state: Enemy['state']): void {
  e.state = state;
  e.stateElapsed = 0;
}

function perceive(e: Enemy, ctx: E002Context): boolean {
  const p = ctx.player;
  if (!p.alive) return false;
  if (dist(e.x, e.y, p.x, p.y) > ctx.cfg.perception) return false;
  if (!ctx.canSee(e)) return false;
  e.hasMemory = true;
  e.lastSeen = { x: p.x, y: p.y };
  e.lastSeenTime = ctx.time;
  return true;
}

function memoryValid(e: Enemy, ctx: E002Context): boolean {
  return e.hasMemory && ctx.time - e.lastSeenTime <= ctx.cfg.lastSeenMemorySeconds + TIME_EPS;
}

/** Um passo da IA de E002 materializado. */
export function updateE002(e: Enemy, ctx: E002Context): void {
  if (!e.active || e.state === 'DEAD' || e.state === 'SPAWN_WARNING') return;
  const cfg = ctx.cfg;
  e.stateElapsed += ctx.dt;
  if (e.frozen) return;
  switch (e.state) {
    case 'IDLE':
      if (perceive(e, ctx)) {
        enter(e, 'APPROACH');
        approach(e, ctx, true);
      }
      return;
    case 'APPROACH':
      approach(e, ctx, perceive(e, ctx));
      return;
    case 'TELEGRAPH':
      if (e.stateElapsed >= cfg.telegraphSeconds - TIME_EPS) {
        enter(e, 'DIVE');
        e.attackId = ctx.nextAttackId();
        e.attackTested = false;
        diveStep(e, ctx);
      }
      return;
    case 'DIVE':
      diveStep(e, ctx);
      return;
    case 'LANDED':
      // Parado e atingível, sem contato ofensivo; 1 s satisfaz o mínimo genérico de 0,5 s.
      if (e.stateElapsed >= cfg.landingRecoverySeconds - TIME_EPS) enter(e, 'REPOSITION');
      return;
    case 'REPOSITION': {
      if (e.stateElapsed >= cfg.additionalIntervalSeconds - TIME_EPS) {
        e.repositionSide = e.repositionSide === 1 ? -1 : 1;
        enter(e, memoryValid(e, ctx) ? 'APPROACH' : 'IDLE');
        return;
      }
      const side = { x: -e.commitDir.y * e.repositionSide, y: e.commitDir.x * e.repositionSide };
      const step = cfg.moveSpeed * ctx.dt;
      ctx.move(e, side.x * step, side.y * step);
      return;
    }
    default:
      return;
  }
}

function approach(e: Enemy, ctx: E002Context, visible: boolean): void {
  const cfg = ctx.cfg;
  const p = ctx.player;
  if (visible && dist(e.x, e.y, p.x, p.y) <= cfg.attackTriggerDistance) {
    // Compromisso: origem, alvo e direção fixos; a trajetória já é resolvida contra sólidos para o anúncio.
    enter(e, 'TELEGRAPH');
    e.commitOrigin = { x: e.x, y: e.y };
    e.commitTarget = { x: p.x, y: p.y };
    const d = normalize(p.x - e.x, p.y - e.y);
    e.commitDir = d.x === 0 && d.y === 0 ? { ...e.commitDir } : d;
    e.diveReach = ctx.resolveDiveReach(e, e.commitOrigin, e.commitDir, cfg.diveDistance);
    e.diveEnd = ctx.resolveLanding(e, e.commitOrigin, e.diveReach);
    e.facing = nearestDirection(angleOf(e.commitDir.x, e.commitDir.y), 8);
    ctx.onTelegraph(e);
    return;
  }
  if (!memoryValid(e, ctx)) {
    enter(e, 'IDLE');
    return;
  }
  if (!visible && dist(e.x, e.y, e.lastSeen.x, e.lastSeen.y) <= 2) {
    enter(e, 'IDLE');
    return;
  }
  const wp = ctx.waypoint(e, e.lastSeen);
  const fwd = normalize(wp.x - e.x, wp.y - e.y);
  if (fwd.x === 0 && fwd.y === 0) return;
  e.facing = nearestDirection(angleOf(fwd.x, fwd.y), 8);
  ctx.move(e, fwd.x * cfg.moveSpeed * ctx.dt, fwd.y * cfg.moveSpeed * ctx.dt);
}

/**
 * Segmento reto origem → alcance em diveSeconds. O dano testa a passagem pelo trecho varrido do alcance anunciado
 * (P07 no caminho é atingida sem o morcego parar em cima dela); o corpo anda só até o pouso livre.
 */
function diveStep(e: Enemy, ctx: E002Context): void {
  const cfg = ctx.cfg;
  const k = Math.min(1, e.stateElapsed / cfg.diveSeconds);
  const k0 = Math.max(0, Math.min(1, (e.stateElapsed - ctx.dt) / cfg.diveSeconds));
  const done = e.stateElapsed >= cfg.diveSeconds - TIME_EPS;
  const along = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  if (!e.attackTested) {
    const outcome = ctx.diveHit(e, along(e.commitOrigin, e.diveReach, k0), along(e.commitOrigin, e.diveReach, done ? 1 : k));
    if (outcome !== 'miss') e.attackTested = true;
  }
  const from = { x: e.x, y: e.y };
  let to = done ? { ...e.diveEnd } : along(e.commitOrigin, e.diveEnd, k);
  if (done && !ctx.landingFree(e, to)) to = from;
  e.x = to.x;
  e.y = to.y;
  if (done) enter(e, 'LANDED');
}

/** Progresso 0…1 dos estados de duração fixa de E002. */
export function e002StateProgress(e: Enemy, cfg: E002Config): number {
  const durations: Partial<Record<Enemy['state'], number>> = {
    SPAWN_WARNING: cfg.spawnWarningSeconds,
    TELEGRAPH: cfg.telegraphSeconds,
    DIVE: cfg.diveSeconds,
    LANDED: cfg.landingRecoverySeconds,
    REPOSITION: cfg.additionalIntervalSeconds,
  };
  const d = durations[e.state];
  return d ? Math.min(1, e.stateElapsed / d) : 0;
}

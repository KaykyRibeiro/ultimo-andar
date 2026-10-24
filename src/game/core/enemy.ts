// IA de E001 (Rato de Cabo) como máquina de estados pura. O mundo é acessado por EnemyContext.
import type { EnemyStateName, Vec2 } from '../../shared/contract';
import type { GameConfig } from '../config';
import { angleOf, dist, nearestDirection, normalize, TIME_EPS } from './math';

export type EnemyConfig = GameConfig['enemy'];

export type EnemyKind = 'E001' | 'E002';
/** wave: ondas da arena fixa (Etapas 1–2); encounter: sala da Etapa 3; boss: reforço de B001; qa: teste. */
export type EnemyOrigin = 'wave' | 'encounter' | 'boss' | 'qa';

export interface Enemy {
  /** ID de instância único na tentativa (nunca reaproveitado, mesmo com o slot do pool). */
  id: number;
  active: boolean;
  kind: EnemyKind;
  /** Colisor nos pés e armadura da definição (E001: etapa1.json; E002: etapa3.json). */
  radius: number;
  armor: number;
  origin: EnemyOrigin;
  /** Etapa 3: emissão finita que gerou a instância (null fora de sala/reforço). */
  emissionId: string | null;
  /** Etapa 3: sala dona (vazio nas Etapas 1–2). */
  roomId: string;
  /** E002: alvo fixado no telegráfico; alcance varrido (parado só por sólidos) e pouso livre de corpos. */
  commitTarget: Vec2;
  diveReach: Vec2;
  diveEnd: Vec2;
  state: EnemyStateName;
  stateElapsed: number;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  spawnPointId: string | null;
  fromWave: boolean;
  /** Ordem de surgimento: define o lado inicial do reposicionamento. */
  spawnOrder: number;
  frozen: boolean;
  hasMemory: boolean;
  lastSeen: Vec2;
  lastSeenTime: number;
  commitOrigin: Vec2;
  commitDir: Vec2;
  attackId: number;
  attackTested: boolean;
  repositionSide: 1 | -1;
  facing: number;
  zigzagPhase: number;
}

export function createEnemySlot(): Enemy {
  return {
    id: 0,
    active: false,
    kind: 'E001',
    radius: 0,
    armor: 0,
    origin: 'qa',
    emissionId: null,
    roomId: '',
    commitTarget: { x: 0, y: 0 },
    diveReach: { x: 0, y: 0 },
    diveEnd: { x: 0, y: 0 },
    state: 'DEAD',
    stateElapsed: 0,
    x: 0,
    y: 0,
    health: 0,
    maxHealth: 0,
    spawnPointId: null,
    fromWave: false,
    spawnOrder: 0,
    frozen: false,
    hasMemory: false,
    lastSeen: { x: 0, y: 0 },
    lastSeenTime: 0,
    commitOrigin: { x: 0, y: 0 },
    commitDir: { x: 1, y: 0 },
    attackId: 0,
    attackTested: false,
    repositionSide: 1,
    facing: 0,
    zigzagPhase: 0,
  };
}

export type AttackOutcome = 'hit' | 'blocked' | 'miss';

export interface EnemyContext {
  time: number;
  dt: number;
  cfg: EnemyConfig;
  player: { x: number; y: number; r: number; alive: boolean };
  /** Visão até os pés de P07, bloqueada por sightBlockTags. */
  canSee(enemy: Enemy): boolean;
  /** Próximo ponto de navegação até target (linha direta ou BFS por tiles). */
  waypoint(enemy: Enemy, target: Vec2): Vec2;
  /** Move com colisão (sólidos de caminhada e corpos). */
  move(enemy: Enemy, dx: number, dy: number): void;
  /** Testa a área ativa contra P07. 'miss' mantém o teste disponível na janela. */
  attack(enemy: Enemy, center: Vec2, radius: number): AttackOutcome;
  nextAttackId(): number;
  onTelegraph(enemy: Enemy, center: Vec2, radius: number): void;
}

export function attackCenter(e: Enemy, cfg: EnemyConfig): Vec2 {
  return {
    x: e.commitOrigin.x + e.commitDir.x * cfg.attack.centerOffset,
    y: e.commitOrigin.y + e.commitDir.y * cfg.attack.centerOffset,
  };
}

function enter(e: Enemy, state: EnemyStateName): void {
  e.state = state;
  e.stateElapsed = 0;
}

function perceive(e: Enemy, ctx: EnemyContext): boolean {
  const p = ctx.player;
  if (!p.alive) return false;
  if (dist(e.x, e.y, p.x, p.y) > ctx.cfg.perceptionRadius) return false;
  if (!ctx.canSee(e)) return false;
  e.hasMemory = true;
  e.lastSeen = { x: p.x, y: p.y };
  e.lastSeenTime = ctx.time;
  return true;
}

function memoryValid(e: Enemy, ctx: EnemyContext): boolean {
  return e.hasMemory && ctx.time - e.lastSeenTime <= ctx.cfg.lastSeenMemorySeconds + TIME_EPS;
}

/** Um passo da IA para inimigo materializado (SPAWN_WARNING e DEAD são tratados fora). */
export function updateEnemy(e: Enemy, ctx: EnemyContext): void {
  if (!e.active || e.state === 'DEAD' || e.state === 'SPAWN_WARNING') return;
  const cfg = ctx.cfg;
  e.stateElapsed += ctx.dt;
  if (e.frozen) return;

  switch (e.state) {
    case 'IDLE': {
      if (perceive(e, ctx)) {
        enter(e, 'CHASE');
        chase(e, ctx, true);
      }
      return;
    }
    case 'CHASE':
      chase(e, ctx, perceive(e, ctx));
      return;
    case 'TELEGRAPH':
      if (e.stateElapsed >= cfg.attack.telegraphSeconds - TIME_EPS) {
        enter(e, 'ATTACK');
        e.attackId = ctx.nextAttackId();
        e.attackTested = false;
        tryBite(e, ctx);
      }
      return;
    case 'ATTACK':
      if (e.stateElapsed >= cfg.attack.activeSeconds - TIME_EPS) {
        enter(e, 'RECOVERY');
        return;
      }
      tryBite(e, ctx);
      return;
    case 'RECOVERY':
      if (e.stateElapsed >= cfg.attack.recoverySeconds - TIME_EPS) enter(e, 'REPOSITION');
      return;
    case 'REPOSITION': {
      if (e.stateElapsed >= cfg.attack.additionalIntervalSeconds - TIME_EPS) {
        e.repositionSide = e.repositionSide === 1 ? -1 : 1;
        if (memoryValid(e, ctx)) enter(e, 'CHASE');
        else enter(e, 'IDLE');
        return;
      }
      // Deslocamento lateral à última direção comprometida, sem ataque.
      const side = { x: -e.commitDir.y * e.repositionSide, y: e.commitDir.x * e.repositionSide };
      const step = cfg.moveSpeed * ctx.dt;
      ctx.move(e, side.x * step, side.y * step);
      return;
    }
  }
}

function chase(e: Enemy, ctx: EnemyContext, visible: boolean): void {
  const cfg = ctx.cfg;
  const p = ctx.player;
  if (visible && dist(e.x, e.y, p.x, p.y) <= cfg.attack.triggerDistance) {
    // Compromisso: origem, alvo e direção fixos a partir daqui.
    enter(e, 'TELEGRAPH');
    e.commitOrigin = { x: e.x, y: e.y };
    const d = normalize(p.x - e.x, p.y - e.y);
    e.commitDir = d.x === 0 && d.y === 0 ? { ...e.commitDir } : d;
    e.facing = nearestDirection(angleOf(e.commitDir.x, e.commitDir.y), 8);
    ctx.onTelegraph(e, attackCenter(e, cfg), cfg.attack.radius);
    return;
  }
  if (!memoryValid(e, ctx)) {
    enter(e, 'IDLE');
    return;
  }
  const toLast = dist(e.x, e.y, e.lastSeen.x, e.lastSeen.y);
  if (!visible && toLast <= 2) {
    enter(e, 'IDLE');
    return;
  }

  const wp = ctx.waypoint(e, e.lastSeen);
  const fwd = normalize(wp.x - e.x, wp.y - e.y);
  if (fwd.x === 0 && fwd.y === 0) return;
  // Zigue-zague: deslocamento lateral A·sen(2πt/P); a velocidade final é limitada a moveSpeed.
  const w = (2 * Math.PI) / cfg.zigzagPeriodSeconds;
  const nearFactor = Math.max(0, Math.min(1, (toLast - cfg.attack.triggerDistance) / 64));
  const lateral = cfg.zigzagAmplitude * w * Math.cos(w * ctx.time + e.zigzagPhase) * nearFactor;
  let vx = fwd.x * cfg.moveSpeed - fwd.y * lateral;
  let vy = fwd.y * cfg.moveSpeed + fwd.x * lateral;
  const speed = Math.hypot(vx, vy);
  if (speed > cfg.moveSpeed) {
    vx = (vx / speed) * cfg.moveSpeed;
    vy = (vy / speed) * cfg.moveSpeed;
  }
  e.facing = nearestDirection(angleOf(vx, vy), 8);
  ctx.move(e, vx * ctx.dt, vy * ctx.dt);
}

function tryBite(e: Enemy, ctx: EnemyContext): void {
  if (e.attackTested) return;
  const outcome = ctx.attack(e, attackCenter(e, ctx.cfg), ctx.cfg.attack.radius);
  if (outcome !== 'miss') e.attackTested = true;
}

/** Progresso 0…1 dos estados de duração fixa (para animação/telegráfico). */
export function enemyStateProgress(e: Enemy, cfg: EnemyConfig): number {
  const durations: Partial<Record<EnemyStateName, number>> = {
    SPAWN_WARNING: cfg.spawnWarningSeconds,
    TELEGRAPH: cfg.attack.telegraphSeconds,
    ATTACK: cfg.attack.activeSeconds,
    RECOVERY: cfg.attack.recoverySeconds,
    REPOSITION: cfg.attack.additionalIntervalSeconds,
  };
  const d = durations[e.state];
  return d ? Math.min(1, e.stateElapsed / d) : 0;
}

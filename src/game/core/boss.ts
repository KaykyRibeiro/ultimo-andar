// B001 — Zelador das Chaves (spec-ciclo.md, "B001 — encontro completo"). Máquina de estados pura em passos
// inteiros: cada estado de duração D termina no primeiro passo com (tick − entrada) >= round(D × stepHz),
// então preparação, execução, janelas e espera são exatas e nunca encurtadas pela fase.
// O mundo (colisão, P07, dano, emissão de eventos) chega por BossContext; reforços e caixas ficam com a tentativa.
import type { BossStateName, Vec2 } from '../../shared/contract';
import type { RunData } from '../config';
import type { AttackOutcome } from './enemy';
import type { Rect } from './geometry';
import { angleOf, dist, nearestDirection, normalize } from './math';

export type BossConfig = RunData['boss'];
type AttackKind = 'A' | 'B';

export interface BossKey {
  id: number;
  attackId: number;
  x: number;
  y: number;
  dir: Vec2;
  traveled: number;
}

export interface BossResidual {
  attackId: number;
  origin: Vec2;
  dir: Vec2;
  startTick: number;
  endTick: number;
}

export interface BossContext {
  tick: number;
  dt: number;
  stepHz: number;
  cfg: BossConfig;
  player: { x: number; y: number; r: number; alive: boolean };
  waypoint(target: Vec2): Vec2;
  move(dx: number, dy: number): void;
  /** Primeiro ponto de estrutura (parede/coluna/limite) dentro do cone; null = nenhum. */
  coneStructureHit(origin: Vec2, dir: Vec2, radius: number, degrees: number): Vec2 | null;
  /** Círculo de P07 dentro do cone e sem cobertura entre a origem e P07. */
  coneHitsPlayer(origin: Vec2, dir: Vec2, radius: number, degrees: number): boolean;
  /** Dano em P07 com proteção global; 'blocked' consome o teste do attackId. */
  damagePlayer(amount: number, attackId: number, attackName: string): AttackOutcome;
  /** Segmento a → b livre de estrutura (nascimento da chave). */
  segmentFree(a: Vec2, b: Vec2): boolean;
  /** Varredura da chave: frações [0,1] do primeiro bloqueador e de P07 (null = não toca). */
  sweepKey(from: Vec2, d: Vec2, radius: number): { blocker: number | null; player: number | null };
  nextAttackId(): number;
  nextProjectileId(): number;
  onStateChanged(from: BossStateName, to: BossStateName): void;
  onPhaseChanged(phase: 1 | 2): void;
  onAttackFailed(attackId: number): void;
}

/** Rótulos de ataque para a tela de morte (D-022: vêm do jogo; nomes propostos em design/ui/etapa3-ciclo.md P-08). */
export const BOSS_ATTACK_NAMES = { A: 'Varredura das chaves', residual: 'Resíduo da varredura', B: 'Chave arremessada' } as const;

const WINDOW_STATES: ReadonlySet<BossStateName> = new Set(['ARM_PINNED', 'FOLLOW_THROUGH', 'RECOVERY']);
/** Execução comprometida: termina antes da transição de fase (spec, "Máquina geral e fases"). */
const COMMITTED_STATES: ReadonlySet<BossStateName> = new Set(['PREPARE_A', 'SWING_A', 'ARM_PINNED', 'FOLLOW_THROUGH', 'PREPARE_B', 'THROW_B', 'RECOVERY']);

export class BossFight {
  readonly instanceId: string;
  /** Alvo de projétil aliado (negativo: não colide com IDs do pool de inimigos). */
  readonly targetId = -1000;
  x: number;
  y: number;
  readonly radius: number;
  health: number;
  readonly maxHealth: number;
  state: BossStateName = 'INTRO';
  stateTick: number;
  phase: 1 | 2 = 1;
  pendingPhase = false;
  /** Índice dentro do padrão da fase atual. */
  patternIndex = 0;
  lastAttack: AttackKind | null = null;
  /** Fase 2 começa pelo oposto do último ataque comprometido. */
  phase2First: AttackKind = 'A';
  commitOrigin: Vec2 = { x: 0, y: 0 };
  commitDir: Vec2 = { x: 1, y: 0 };
  commitTarget: Vec2 = { x: 0, y: 0 };
  attackId = 0;
  attackKind: AttackKind | null = null;
  attackTested = false;
  /** attackIds que acertaram P07 (um impacto máximo por ataque). */
  readonly hitIds: number[] = [];
  armPinPoint: Vec2 | null = null;
  residual: BossResidual | null = null;
  falseDoors: Array<{ id: string; rect: Rect }> = [];
  falseDoorsUntilTick = 0;
  key: BossKey | null = null;
  facing = 2;
  dead = false;
  deathTick = -1;
  /** Mudou o conjunto de coberturas temporárias (a sala reconstrói os colisores). */
  coverChanged = false;

  constructor(
    readonly cfg: BossConfig,
    start: Vec2,
    tick: number,
    instanceId: string,
    /** INTRO usa o aviso de surgimento (generation.spawnWarningSeconds); falsas portas em tiles. */
    private readonly geometry: { introSeconds: number; tileSize: number },
  ) {
    this.instanceId = instanceId;
    this.x = start.x;
    this.y = start.y;
    this.radius = cfg.colliderRadius;
    this.health = cfg.health;
    this.maxHealth = cfg.health;
    this.stateTick = tick;
  }

  /** Armadura 10 fora das janelas; 0 em ARM_PINNED, FOLLOW_THROUGH e RECOVERY. Nunca invulnerável. */
  get armor(): number {
    return WINDOW_STATES.has(this.state) ? this.cfg.armorDuringRecovery : this.cfg.armorOutsideRecovery;
  }

  get damageable(): boolean {
    return !this.dead;
  }

  /** Próximo ataque do padrão da fase (fase 1: A,A,B; fase 2: alternado, começando pelo oposto). */
  nextAttack(): AttackKind {
    if (this.phase === 1) return (this.cfg.phase1Pattern[this.patternIndex % this.cfg.phase1Pattern.length] ?? 'A') as AttackKind;
    const p2 = this.cfg.phase2Pattern as AttackKind[];
    const start = Math.max(0, p2.indexOf(this.phase2First));
    return p2[(start + this.patternIndex) % p2.length] ?? 'A';
  }

  phaseThresholdHealth(): number {
    return this.cfg.health * this.cfg.phaseThresholdFraction;
  }

  /** Dano já calculado com a armadura atual. Cruzar o limiar marca pendingPhase; morte prevalece. */
  applyDamage(amount: number, tick: number): void {
    if (this.dead) return;
    this.health -= amount;
    if (this.phase === 1 && !this.pendingPhase && this.health <= this.phaseThresholdHealth()) this.pendingPhase = true;
    if (this.health <= 0) this.kill(tick);
  }

  kill(tick: number): void {
    if (this.dead) return;
    this.health = Math.min(0, this.health);
    this.dead = true;
    this.deathTick = tick;
    this.state = 'DEAD';
    this.clearAttackObjects();
  }

  clearAttackObjects(): void {
    if (this.falseDoors.length > 0) this.coverChanged = true;
    this.falseDoors = [];
    this.residual = null;
    this.key = null;
    this.armPinPoint = null;
  }

  ticks(seconds: number, ctx: BossContext): number {
    return Math.round(seconds * ctx.stepHz);
  }

  elapsed(ctx: BossContext): number {
    return ctx.tick - this.stateTick;
  }

  private enter(state: BossStateName, ctx: BossContext): void {
    const from = this.state;
    this.state = state;
    this.stateTick = ctx.tick;
    ctx.onStateChanged(from, state);
  }

  private commit(kind: AttackKind, ctx: BossContext): void {
    const p = ctx.player;
    // Direção fixada pela posição observada no início do telegráfico; nada de input futuro.
    this.commitOrigin = { x: this.x, y: this.y };
    this.commitTarget = { x: p.x, y: p.y };
    const d = normalize(p.x - this.x, p.y - this.y);
    this.commitDir = d.x === 0 && d.y === 0 ? { ...this.commitDir } : d;
    this.facing = nearestDirection(angleOf(this.commitDir.x, this.commitDir.y), 8);
    this.attackKind = kind;
    this.attackId = ctx.nextAttackId();
    this.attackTested = false;
    this.armPinPoint = null;
    this.lastAttack = kind;
    this.patternIndex++;
    this.enter(kind === 'A' ? 'PREPARE_A' : 'PREPARE_B', ctx);
  }

  /** Um passo. Morte já resolvida fora (applyDamage). */
  update(ctx: BossContext): void {
    if (this.dead) return;
    const c = this.cfg;
    this.coverChanged = false;
    this.updateKey(ctx);
    this.updateResidual(ctx);
    if (this.falseDoors.length > 0 && ctx.tick >= this.falseDoorsUntilTick) {
      this.falseDoors = [];
      this.coverChanged = true;
    }
    if (!ctx.player.alive) return;
    // Em APPROACH/WAIT a transição de fase começa já; execução comprometida termina antes.
    if (this.pendingPhase && (this.state === 'APPROACH' || this.state === 'WAIT')) {
      this.beginPhaseTransition(ctx);
      return;
    }
    const e = this.elapsed(ctx);
    switch (this.state) {
      case 'INTRO':
        if (e >= this.ticks(this.geometry.introSeconds, ctx)) this.enter('APPROACH', ctx);
        return;
      case 'APPROACH':
        this.approach(ctx);
        return;
      case 'PREPARE_A':
        if (e >= this.ticks(c.A.telegraphSeconds, ctx)) {
          this.armPinPoint = ctx.coneStructureHit(this.commitOrigin, this.commitDir, c.A.range, c.A.coneDegrees);
          this.enter('SWING_A', ctx);
          this.testSwing(ctx);
        }
        return;
      case 'SWING_A':
        if (e >= this.ticks(c.A.executeSeconds, ctx)) {
          // Resíduo anunciado por 1 s na zona varrida, com um pulso no fim; acaba antes da próxima preparação.
          this.residual = {
            attackId: ctx.nextAttackId(),
            origin: { ...this.commitOrigin },
            dir: { ...this.commitDir },
            startTick: ctx.tick,
            endTick: ctx.tick + this.ticks(c.A.residualDurationSeconds, ctx),
          };
          this.enter(this.armPinPoint ? 'ARM_PINNED' : 'FOLLOW_THROUGH', ctx);
          return;
        }
        this.testSwing(ctx);
        return;
      case 'ARM_PINNED':
      case 'FOLLOW_THROUGH':
        if (e >= this.ticks(c.A.armPinnedSeconds, ctx)) this.enter('RECOVERY', ctx);
        return;
      case 'PREPARE_B':
        if (e >= this.ticks(c.B.telegraphSeconds, ctx)) {
          this.enter('THROW_B', ctx);
          this.throwKey(ctx);
        }
        return;
      case 'THROW_B':
        if (e >= this.ticks(c.B.executeSeconds, ctx)) this.enter('RECOVERY', ctx);
        return;
      case 'RECOVERY':
        if (e >= this.ticks(c.recoverySeconds, ctx)) {
          this.armPinPoint = null;
          if (this.pendingPhase) this.beginPhaseTransition(ctx);
          else this.enter('WAIT', ctx);
        }
        return;
      case 'WAIT':
        // −10% só da espera na fase 2; aviso, execução e recuperação não mudam.
        if (e >= this.ticks(this.phase === 1 ? c.sequenceIntervalSeconds : c.phase2SequenceIntervalSeconds, ctx)) this.enter('APPROACH', ctx);
        return;
      case 'PHASE_TRANSITION':
        if (e >= this.ticks(c.phaseWarningSeconds, ctx)) {
          this.phase = 2;
          this.pendingPhase = false;
          this.patternIndex = 0;
          ctx.onPhaseChanged(2);
          this.enter('APPROACH', ctx);
        }
        return;
      default:
        return;
    }
  }

  private beginPhaseTransition(ctx: BossContext): void {
    // Limpa portas falsas, resíduo e chave; não cura; sem golpe de contato.
    this.clearAttackObjects();
    this.phase2First = this.lastAttack === 'A' ? 'B' : 'A';
    this.enter('PHASE_TRANSITION', ctx);
  }

  private approach(ctx: BossContext): void {
    const p = ctx.player;
    const c = this.cfg;
    const next = this.nextAttack();
    const d = dist(this.x, this.y, p.x, p.y);
    const trigger = next === 'A' ? c.A.approachTriggerDistance : c.B.projectileRange;
    if (d <= trigger) {
      this.commit(next, ctx);
      return;
    }
    const wp = ctx.waypoint({ x: p.x, y: p.y });
    const fwd = normalize(wp.x - this.x, wp.y - this.y);
    if (fwd.x === 0 && fwd.y === 0) return;
    this.facing = nearestDirection(angleOf(fwd.x, fwd.y), 8);
    ctx.move(fwd.x * c.moveSpeed * ctx.dt, fwd.y * c.moveSpeed * ctx.dt);
  }

  /** Um impacto máximo por attackId durante a execução; cobertura entre a origem e P07 bloqueia. */
  private testSwing(ctx: BossContext): void {
    if (this.attackTested || !ctx.player.alive) return;
    const a = this.cfg.A;
    if (!ctx.coneHitsPlayer(this.commitOrigin, this.commitDir, a.range, a.coneDegrees)) return;
    const outcome = ctx.damagePlayer(this.cfg.referenceDamage * a.damageMultiplier, this.attackId, BOSS_ATTACK_NAMES.A);
    this.attackTested = true;
    if (outcome === 'hit') this.hitIds.push(this.attackId);
  }

  private updateResidual(ctx: BossContext): void {
    const r = this.residual;
    if (!r || ctx.tick < r.endTick) return;
    // Pulso final antes de remover, sem empilhar por quadro; proteção global de P07 vale.
    const a = this.cfg.A;
    if (ctx.player.alive && ctx.coneHitsPlayer(r.origin, r.dir, a.range, a.coneDegrees)) {
      const outcome = ctx.damagePlayer(a.residualDamagePerPulse, r.attackId, BOSS_ATTACK_NAMES.residual);
      if (outcome === 'hit') this.hitIds.push(r.attackId);
    }
    this.residual = null;
  }

  private throwKey(ctx: BossContext): void {
    const b = this.cfg.B;
    const ts = this.geometry.tileSize;
    this.falseDoors = b.falseDoors.map((r, i) => ({ id: `false-door-${this.attackId}-${i}`, rect: { x: r.x * ts, y: r.y * ts, w: r.width * ts, h: r.height * ts } }));
    this.falseDoorsUntilTick = ctx.tick + this.ticks(b.falseDoorLifetimeSeconds, ctx);
    this.coverChanged = true;
    // Nasce na face do colisor voltada para a direção, a rBoss + rProjétil do centro, se o segmento estiver livre.
    const off = this.radius + b.projectileRadius;
    const spawn = { x: this.commitOrigin.x + this.commitDir.x * off, y: this.commitOrigin.y + this.commitDir.y * off };
    if (!ctx.segmentFree(this.commitOrigin, spawn)) {
      ctx.onAttackFailed(this.attackId);
      return;
    }
    this.key = { id: ctx.nextProjectileId(), attackId: this.attackId, x: spawn.x, y: spawn.y, dir: { ...this.commitDir }, traveled: 0 };
  }

  private updateKey(ctx: BossContext): void {
    const k = this.key;
    if (!k) return;
    const b = this.cfg.B;
    const len = Math.min(b.projectileSpeed * ctx.dt, b.projectileRange - k.traveled);
    const d = { x: k.dir.x * len, y: k.dir.y * len };
    const hit = ctx.sweepKey(k, d, b.projectileRadius);
    if (hit.player !== null && (hit.blocker === null || hit.player <= hit.blocker) && ctx.player.alive) {
      // Destruída ao acertar, inclusive se a proteção rejeitar o dano.
      const outcome = ctx.damagePlayer(this.cfg.referenceDamage * b.damageMultiplier, k.attackId, BOSS_ATTACK_NAMES.B);
      if (outcome === 'hit') this.hitIds.push(k.attackId);
      this.key = null;
      return;
    }
    if (hit.blocker !== null) {
      this.key = null;
      return;
    }
    k.x += d.x;
    k.y += d.y;
    k.traveled += len;
    if (k.traveled >= b.projectileRange - 1e-9) this.key = null;
  }

  /** Progresso 0…1 do estado atual quando ele tem duração fixa. */
  stateProgress(tick: number, stepHz: number): number {
    const c = this.cfg;
    const d: Partial<Record<BossStateName, number>> = {
      INTRO: this.geometry.introSeconds,
      PREPARE_A: c.A.telegraphSeconds,
      SWING_A: c.A.executeSeconds,
      ARM_PINNED: c.A.armPinnedSeconds,
      FOLLOW_THROUGH: c.A.armPinnedSeconds,
      PREPARE_B: c.B.telegraphSeconds,
      THROW_B: c.B.executeSeconds,
      RECOVERY: c.recoverySeconds,
      WAIT: this.phase === 1 ? c.sequenceIntervalSeconds : c.phase2SequenceIntervalSeconds,
      PHASE_TRANSITION: c.phaseWarningSeconds,
    };
    const s = d[this.state];
    if (!s) return 0;
    return Math.min(1, (tick - this.stateTick) / Math.round(s * stepHz));
  }

  directionDeg(): number {
    return angleOf(this.commitDir.x, this.commitDir.y);
  }
}


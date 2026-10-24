// Simulação determinística da arena da Etapa 1, sem Phaser. Avança em passos fixos de 1/stepHz s.
// Ordem do passo (spec): mira → inícios de ações → disparo → movimento → impactos/mortes →
// confirmações (recarga, cura, cargas, coletas) → ondas.
import type {
  CapsuleView,
  EnemyView,
  GameEvent,
  GameEventBody,
  GamePhase,
  DamageContributor,
  DeathCause,
  GameSnapshot,
  HealInterruptReason,
  ProjectileView,
  QaAction,
  ReloadCancelReason,
  Vec2,
  WeaponId,
  WeaponView,
} from '../../shared/contract';
import { CONTRACT_VERSION } from '../../shared/contract';
import type { GameConfig, WeaponDef } from '../config';
import { initialAim, legsDirection, updateAim, type AimState } from './aim';
import {
  buildArena,
  circleBlockedStatic,
  findTilePath,
  moveCircle,
  nearestFreePoint,
  segmentBlocked,
  sweepCircleStatic,
  tileCenter,
  type Arena,
  type Body,
  type SpawnPoint,
} from './arena';
import { computeDash } from './dash';
import { createEnemySlot, enemyStateProgress, updateEnemy, attackCenter, type AttackOutcome, type Enemy, type EnemyContext } from './enemy';
import { circlesOverlap, lineCircle, segmentHit } from './geometry';
import { dirFromDeg, dist, distSq, normalize, TIME_EPS } from './math';
import { Rng } from './rng';
import {
  addReserve,
  cadenceReady,
  cancelReload,
  canStartReload,
  computeDamage,
  consumeShot,
  cooldownRemaining,
  createWeapon,
  hasAmmoForShot,
  reloadProgress,
  startReload,
  updateReload,
  type WeaponInstance,
} from './weapons';
import { WaveDirector, type WaveHost } from './waves';

export interface InputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fire: boolean;
}

export type InputAction = QaAction;

export interface PlayerState {
  x: number;
  y: number;
  r: number;
  health: number;
  alive: boolean;
  aim: AimState;
  legs: number;
  moving: boolean;
  dashCharges: number;
  /** Início do relógio da próxima carga (válido com cargas < máximo). */
  dashRechargeStart: number;
  dashActive: boolean;
  dashStart: number;
  dashFrom: Vec2;
  dashTo: Vec2;
  postDamageUntil: number;
  healing: boolean;
  healStart: number;
  flasks: number;
}

interface Projectile {
  id: number;
  active: boolean;
  activationId: number;
  slot: number;
  def: WeaponDef;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  angleDeg: number;
  traveled: number;
  hitIds: number[];
  critical: boolean;
}

interface Capsule {
  id: number;
  active: boolean;
  x: number;
  y: number;
  age: number;
  bornTick: number;
  enemyId: number | null;
}

/** Nome do ataque de E001 na tela de morte (proposta de design/ui/etapa1-hud.md §7). */
const E001_ATTACK_NAME = 'Mordida';
/** Janela do "maior contribuinte de dano" (CONC sistemas/09, Morte e estatísticas). */
const DEATH_RECAP_WINDOW_SECONDS = 5;
const PROJECTILE_POOL_SIZE = 96;
const CAPSULE_POOL_SIZE = 32;
const EVENT_LOG_SIZE = 1000;
const PLAYER_BODY_ID = -1;

export class Simulation {
  readonly cfg: GameConfig;
  readonly arena: Arena;
  readonly dt: number;

  seed = 0;
  tick = 0;
  paused = false;
  input: InputState = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, fire: false };

  player!: PlayerState;
  weapons: WeaponInstance[] = [];
  activeSlot = 0;
  readonly enemies: Enemy[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly capsules: Capsule[] = [];
  waves!: WaveDirector;
  killedTotal = 0;
  materializedTotal = 0;

  /** Ajustes de teste (QA). Restauram o padrão no reinício. */
  criticalEnabled = true;
  playerInvulnerable = false;

  private rng!: Rng;
  private actions: InputAction[] = [];
  private nextEnemyId = 1;
  private nextProjectileId = 1;
  private nextActivationId = 1;
  private nextCapsuleId = 1;
  private nextAttackId = 1;
  private spawnOrder = 0;
  private rewardedEnemyIds = new Set<number>();
  private wasFireHeld = false;
  private lastFireBlocked = false;
  private damageLog: Array<DeathCause & { time: number }> = [];
  private lastHit: DeathCause | null = null;
  /** Abates de E001 de onda (a tela de morte compara com o total das ondas). */
  private waveKills = 0;
  /** Cápsulas já anunciadas como "reserva cheia" para o espaço ativo atual. */
  private reserveFullNotified = new Set<number>();
  private reserveFullSlot = -1;

  private readonly eventListeners = new Set<(e: GameEvent) => void>();
  private pendingEvents: GameEvent[] = [];
  private readonly eventLog: Array<GameEvent & { index: number }> = [];
  private eventIndex = 0;

  constructor(cfg: GameConfig, seed: number = cfg.seed) {
    this.cfg = cfg;
    this.dt = 1 / cfg.stepHz;
    this.arena = buildArena(cfg);
    for (let i = 0; i < cfg.enemy.sameTypeCap; i++) this.enemies.push(createEnemySlot());
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) this.projectiles.push(emptyProjectile(cfg.weapons.W001));
    for (let i = 0; i < CAPSULE_POOL_SIZE; i++) this.capsules.push({ id: 0, active: false, x: 0, y: 0, age: 0, bornTick: 0, enemyId: null });
    this.reset(seed);
  }

  get time(): number {
    return this.tick * this.dt;
  }

  get activeWeapon(): WeaponInstance {
    return this.weapons[this.activeSlot] as WeaponInstance;
  }

  get phase(): GamePhase {
    if (!this.player.alive) return 'dead';
    return this.paused ? 'paused' : 'running';
  }

  // ---------------------------------------------------------------- ciclo de vida

  /** Reinício explícito: recria o estado inicial e a seed. */
  reset(seed: number = this.seed || this.cfg.seed): void {
    const cfg = this.cfg;
    this.seed = seed;
    this.rng = new Rng(seed);
    this.tick = 0;
    this.paused = false;
    this.actions = [];
    this.input = { moveX: 0, moveY: 0, aimX: this.arena.playerSpawn.x, aimY: this.arena.playerSpawn.y, fire: false };
    this.criticalEnabled = true;
    this.playerInvulnerable = false;
    this.player = {
      x: this.arena.playerSpawn.x,
      y: this.arena.playerSpawn.y,
      r: cfg.player.radius,
      health: cfg.player.initialHealth,
      alive: true,
      aim: initialAim(cfg.aim.initialAngleDegrees, cfg.aim),
      legs: 0,
      moving: false,
      dashCharges: cfg.player.dash.initialCharges,
      dashRechargeStart: 0,
      dashActive: false,
      dashStart: -Infinity,
      dashFrom: { x: 0, y: 0 },
      dashTo: { x: 0, y: 0 },
      postDamageUntil: -Infinity,
      healing: false,
      healStart: 0,
      flasks: cfg.player.healing.initialFlasks,
    };
    this.player.legs = legsDirection(0, 0, this.player.aim.angleDeg, cfg.aim.legsDirectionCount);
    this.weapons = cfg.player.initialWeapons.map((id) => createWeapon(cfg.weapons[id]));
    this.activeSlot = Math.max(0, cfg.player.initialWeapons.indexOf(cfg.player.initialActiveWeapon));
    for (const e of this.enemies) e.active = false;
    for (const p of this.projectiles) p.active = false;
    for (const c of this.capsules) c.active = false;
    this.waves = new WaveDirector(cfg.arena.waves);
    this.killedTotal = 0;
    this.materializedTotal = 0;
    this.nextEnemyId = 1;
    this.nextProjectileId = 1;
    this.nextActivationId = 1;
    this.nextCapsuleId = 1;
    this.nextAttackId = 1;
    this.spawnOrder = 0;
    this.rewardedEnemyIds = new Set();
    this.wasFireHeld = false;
    this.lastFireBlocked = false;
    this.damageLog = [];
    this.lastHit = null;
    this.waveKills = 0;
    this.reserveFullNotified = new Set();
    this.reserveFullSlot = -1;
    this.pendingEvents = [];
    this.emit({ type: 'restarted', seed });
    this.flushEvents();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.emit({ type: paused ? 'paused' : 'resumed' });
    this.flushEvents();
  }

  queueAction(action: InputAction): void {
    this.actions.push(action);
  }

  onEvent(listener: (e: GameEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  eventsSince(index: number): { events: Array<GameEvent & { index: number }>; nextIndex: number } {
    return { events: this.eventLog.filter((e) => e.index >= index), nextIndex: this.eventIndex };
  }

  /** Um passo fixo. Pausa congela tudo (nem o tick avança). */
  step(): void {
    if (this.paused) return;
    this.tick++;
    const p = this.player;
    if (p.alive) {
      this.updateAimFromInput();
      this.processActions();
      this.tryFire();
    } else {
      this.actions.length = 0;
    }
    this.updatePlayerMovement();
    this.updateProjectiles();
    this.updateEnemies();
    if (p.alive) this.confirmTimers();
    this.updateCapsules();
    this.waves.update(this.waveHost, this.dt);
    this.flushEvents();
  }

  // ---------------------------------------------------------------- entrada e ações

  private updateAimFromInput(): void {
    const p = this.player;
    p.aim = updateAim(p.aim, p, { x: this.input.aimX, y: this.input.aimY }, this.cfg.aim);
  }

  private processActions(): void {
    const actions = this.actions;
    this.actions = [];
    for (const a of actions) {
      switch (a) {
        case 'weapon-1':
        case 'weapon-2':
        case 'weapon-3':
          this.switchWeapon(Number(a.slice(-1)) - 1);
          break;
        case 'weapon-next':
          this.switchWeapon((this.activeSlot + 1) % this.weapons.length);
          break;
        case 'weapon-prev':
          this.switchWeapon((this.activeSlot - 1 + this.weapons.length) % this.weapons.length);
          break;
        case 'reload':
          this.requestReload();
          break;
        case 'dash':
          this.requestDash();
          break;
        case 'heal':
          this.requestHeal();
          break;
      }
    }
  }

  private switchWeapon(slot: number): void {
    if (slot === this.activeSlot || slot < 0 || slot >= this.weapons.length) return;
    const from = this.activeSlot;
    this.cancelActiveReload('weapon-switch');
    this.activeSlot = slot;
    this.emit({ type: 'weaponSwitched', from, to: slot, weaponId: this.activeWeapon.def.id });
  }

  private requestReload(): void {
    const p = this.player;
    const w = this.activeWeapon;
    if (p.dashActive || p.healing || !canStartReload(w)) {
      const reason =
        p.dashActive || p.healing || w.reload !== 'none'
          ? 'state'
          : w.magazine >= w.def.magazineCapacity
            ? 'full'
            : 'noReserve';
      this.emit({ type: 'reloadRejected', slot: this.activeSlot, reason });
      return;
    }
    startReload(w, this.time);
    this.emit({ type: 'reloadStarted', slot: this.activeSlot, waitingCadence: w.reload === 'waiting-cadence' });
  }

  private cancelActiveReload(reason: ReloadCancelReason): void {
    const w = this.activeWeapon;
    if (cancelReload(w)) this.emit({ type: 'reloadCancelled', slot: this.activeSlot, reason });
  }

  private cancelHeal(reason: HealInterruptReason): void {
    if (!this.player.healing) return;
    this.player.healing = false;
    this.emit({ type: 'healInterrupted', reason });
  }

  private requestDash(): void {
    const p = this.player;
    const d = this.cfg.player.dash;
    if (p.dashActive || p.dashCharges <= 0) {
      this.emit({ type: 'dashRejected', chargesLeft: p.dashCharges });
      return;
    }
    const move = normalize(this.input.moveX, this.input.moveY);
    const dir = move.x !== 0 || move.y !== 0 ? move : dirFromDeg(p.aim.angleDeg);
    if (p.dashCharges >= d.maxCharges) p.dashRechargeStart = this.time;
    p.dashCharges--;
    this.cancelActiveReload('dash');
    this.cancelHeal('dash');
    const result = computeDash({
      arena: this.arena,
      start: { x: p.x, y: p.y },
      dir,
      distance: d.distance,
      radius: p.r,
      clearance: this.cfg.combat.clearanceEpsilon,
      hardBlockTags: this.cfg.combat.dashHardBlockTags,
      passThroughTags: this.cfg.combat.dashPassThroughTags,
      passThroughBodies: this.cfg.combat.dashPassThroughTags.has('enemy_body') ? this.enemyBodies(null) : [],
    });
    p.dashActive = true;
    p.dashStart = this.time;
    p.dashFrom = { x: p.x, y: p.y };
    p.dashTo = result.end;
    this.emit({
      type: 'dashStarted',
      chargesLeft: p.dashCharges,
      from: { ...p.dashFrom },
      to: { ...result.end },
      shortened: result.travel < d.distance - 1e-9,
    });
  }

  private requestHeal(): void {
    const p = this.player;
    if (p.dashActive || p.healing || p.flasks <= 0 || p.health >= this.cfg.player.maxHealth) {
      const reason = p.dashActive ? 'dash' : p.healing ? 'state' : p.flasks <= 0 ? 'noFlask' : 'fullHealth';
      this.emit({ type: 'healRejected', reason });
      return;
    }
    this.cancelActiveReload('heal-start');
    p.healing = true;
    p.healStart = this.time;
    this.emit({ type: 'healStarted' });
  }

  private tryFire(): void {
    const held = this.input.fire;
    const pressed = held && !this.wasFireHeld;
    this.wasFireHeld = held;
    if (!held) {
      this.lastFireBlocked = false;
      return;
    }
    const p = this.player;
    const w = this.activeWeapon;
    const now = this.time;
    // Entradas durante dash/cura/recarga não ficam guardadas para depois.
    if (p.dashActive || p.healing || w.reload !== 'none') {
      if (pressed) this.emit({ type: 'shotRejected', slot: this.activeSlot, reason: 'blocked' });
      return;
    }
    if (!cadenceReady(w, now)) return;
    if (!hasAmmoForShot(w)) {
      if (pressed) this.emit({ type: 'shotRejected', slot: this.activeSlot, reason: 'empty' });
      return;
    }
    const angle = p.aim.angleDeg;
    const muzzle = this.muzzlePoint();
    // Segmento pés → cano contra cobertura antes de emitir; bloqueado não gasta carga nem rola crítico.
    if (segmentBlocked(this.arena, p.x, p.y, muzzle.x, muzzle.y, this.cfg.combat.projectileBlockTags, w.def.projectileRadius)) {
      if (!this.lastFireBlocked) this.emit({ type: 'shotBlockedByWall', slot: this.activeSlot });
      this.lastFireBlocked = true;
      return;
    }
    this.lastFireBlocked = false;
    consumeShot(w, now);
    const activationId = this.nextActivationId++;
    const critical = this.criticalEnabled && this.rng.next() < this.cfg.combat.playerCriticalChance;
    for (const offset of w.def.angleOffsetsDeg) {
      this.spawnProjectile(w.def, this.activeSlot, activationId, critical, angle + offset, muzzle);
    }
    this.emit({
      type: 'shotFired',
      slot: this.activeSlot,
      activationId,
      weaponId: w.def.id,
      projectiles: w.def.projectileCount,
      critical,
      muzzle,
      angleDeg: angle,
    });
  }

  /** Origem lógica do disparo: pés + vetor de mira × forwardOffset (ver relatório T05). */
  muzzlePoint(): Vec2 {
    const p = this.player;
    const dir = dirFromDeg(p.aim.angleDeg);
    const off = this.cfg.combat.muzzleForwardOffset;
    return { x: p.x + dir.x * off, y: p.y + dir.y * off };
  }

  // ---------------------------------------------------------------- jogador

  private updatePlayerMovement(): void {
    const p = this.player;
    if (!p.alive) {
      p.moving = false;
      return;
    }
    const d = this.cfg.player.dash;
    if (p.dashActive) {
      const k = Math.min(1, (this.time - p.dashStart) / d.durationSeconds);
      p.x = p.dashFrom.x + (p.dashTo.x - p.dashFrom.x) * k;
      p.y = p.dashFrom.y + (p.dashTo.y - p.dashFrom.y) * k;
      if (this.time - p.dashStart >= d.durationSeconds - TIME_EPS) {
        p.dashActive = false;
        p.x = p.dashTo.x;
        p.y = p.dashTo.y;
      }
      p.moving = true;
      return;
    }
    const mv = normalize(this.input.moveX, this.input.moveY);
    p.moving = mv.x !== 0 || mv.y !== 0;
    p.legs = legsDirection(mv.x, mv.y, p.aim.angleDeg, this.cfg.aim.legsDirectionCount);
    if (!p.moving) return;
    const speed = this.cfg.player.moveSpeed * (p.healing ? this.cfg.player.healing.movementMultiplier : 1);
    const next = moveCircle(
      this.arena,
      p,
      mv.x * speed * this.dt,
      mv.y * speed * this.dt,
      p.r,
      this.cfg.combat.movementSolidTags,
      this.cfg.combat.movementSolidTags.has('enemy_body') ? this.enemyBodies(null) : [],
      PLAYER_BODY_ID,
      this.cfg.combat.clearanceEpsilon,
    );
    p.x = next.x;
    p.y = next.y;
  }

  isDashInvulnerable(): boolean {
    const p = this.player;
    return this.time >= p.dashStart && this.time < p.dashStart + this.cfg.player.dash.invulnerabilitySeconds - TIME_EPS;
  }

  isPostDamageProtected(): boolean {
    return this.time < this.player.postDamageUntil - TIME_EPS;
  }

  /** União das janelas (dash inicial e pós-dano), sem somar durações. */
  isPlayerProtected(): boolean {
    return this.playerInvulnerable || this.isDashInvulnerable() || this.isPostDamageProtected();
  }

  private damagePlayer(amount: number, attackId: number, enemyId: number): 'hit' | 'blocked' {
    const p = this.player;
    if (this.isPlayerProtected()) {
      // Impacto bloqueado não renova nem soma proteção.
      this.emit({ type: 'damageBlocked', attackId, enemyId });
      return 'blocked';
    }
    p.health -= amount;
    p.postDamageUntil = this.time + this.cfg.player.postDamageProtectionSeconds;
    const cause: DeathCause = { attackName: E001_ATTACK_NAME, enemyName: this.cfg.enemy.name, amount };
    this.lastHit = cause;
    this.damageLog.push({ time: this.time, ...cause });
    while (this.damageLog.length > 0 && (this.damageLog[0]?.time ?? 0) < this.time - DEATH_RECAP_WINDOW_SECONDS - TIME_EPS) {
      this.damageLog.shift();
    }
    this.emit({
      type: 'damageTaken',
      amount,
      sourceName: cause.enemyName,
      attackName: cause.attackName,
      attackId,
      enemyId,
      healthAfter: Math.max(0, p.health),
    });
    this.cancelHeal('damage');
    if (p.health <= 0) this.killPlayer();
    return 'hit';
  }

  private killPlayer(): void {
    const p = this.player;
    if (!p.alive) return;
    p.health = 0;
    p.alive = false;
    p.dashActive = false;
    p.moving = false;
    this.cancelActiveReload('death');
    this.cancelHeal('death');
    this.actions = [];
    this.waves.stop();
    this.emit({
      type: 'playerDied',
      cause: this.lastHit,
      topDamageLast5s: this.topDamageContributor(),
      waveIndex: Math.max(0, this.waves.waveIndex + 1),
      kills: this.waveKills,
      totalEnemies: this.cfg.arena.waves.definitions.reduce((n, w) => n + w.spawnPointOrder.length, 0),
      activeSeconds: this.time,
      seed: this.seed,
    });
  }

  /** Maior fonte de dano nos últimos 5 s de tempo ativo antes da morte. */
  private topDamageContributor(): DamageContributor | null {
    const from = this.time - DEATH_RECAP_WINDOW_SECONDS - TIME_EPS;
    const byName = new Map<string, DamageContributor>();
    for (const d of this.damageLog) {
      if (d.time < from) continue;
      const entry = byName.get(d.enemyName) ?? { enemyName: d.enemyName, total: 0, hits: 0 };
      entry.total += d.amount;
      entry.hits++;
      byName.set(d.enemyName, entry);
    }
    let best: DamageContributor | null = null;
    for (const c of byName.values()) if (!best || c.total > best.total) best = c;
    return best;
  }

  /** Confirmações após impactos: recarga, cura e cargas de dash (morte já prevaleceu). */
  private confirmTimers(): void {
    const p = this.player;
    const now = this.time;
    const w = this.activeWeapon;
    const transferred = updateReload(w, now);
    if (transferred !== null) this.emit({ type: 'reloadCompleted', slot: this.activeSlot, transferred });

    const h = this.cfg.player.healing;
    if (p.healing && now - p.healStart >= h.useSeconds - TIME_EPS) {
      p.healing = false;
      const max = this.cfg.player.maxHealth;
      if (p.health >= max) {
        this.emit({ type: 'healInterrupted', reason: 'fullHealth' });
      } else {
        const healed = Math.min(h.healthPerFlask, max - p.health);
        p.flasks--;
        p.health += healed;
        this.emit({ type: 'healCompleted', healed, flasks: p.flasks, health: p.health });
      }
    }

    const d = this.cfg.player.dash;
    if (p.dashCharges < d.maxCharges && now - p.dashRechargeStart >= d.rechargeSeconds - TIME_EPS) {
      p.dashCharges++;
      // Recarga sequencial: o próximo relógio começa onde o anterior terminou; cheio não acumula crédito.
      p.dashRechargeStart += d.rechargeSeconds;
      this.emit({ type: 'dashChargeRecovered', chargesLeft: p.dashCharges });
    }
  }

  // ---------------------------------------------------------------- projéteis

  private spawnProjectile(def: WeaponDef, slot: number, activationId: number, critical: boolean, angleDeg: number, muzzle: Vec2): void {
    let proj = this.projectiles.find((q) => !q.active);
    if (!proj) {
      // Pool fixo: recicla o projétil mais antigo (maior distância percorrida).
      proj = this.projectiles.reduce((a, b) => (b.traveled > a.traveled ? b : a));
    }
    const dir = dirFromDeg(angleDeg);
    proj.id = this.nextProjectileId++;
    proj.active = true;
    proj.activationId = activationId;
    proj.slot = slot;
    proj.def = def;
    proj.dirX = dir.x;
    proj.dirY = dir.y;
    proj.angleDeg = angleDeg;
    proj.traveled = 0;
    proj.hitIds.length = 0;
    proj.critical = critical;
    // Trecho pés → cano já foi validado contra cobertura; ainda pode atingir E001 colado no jogador.
    const p = this.player;
    proj.x = p.x;
    proj.y = p.y;
    if (this.resolveProjectileSegment(proj, muzzle.x - p.x, muzzle.y - p.y, false)) {
      proj.x = muzzle.x;
      proj.y = muzzle.y;
    }
  }

  private updateProjectiles(): void {
    for (const proj of this.projectiles) {
      if (!proj.active) continue;
      const len = Math.min(proj.def.projectileSpeed * this.dt, proj.def.range - proj.traveled);
      const dx = proj.dirX * len;
      const dy = proj.dirY * len;
      if (!this.resolveProjectileSegment(proj, dx, dy, true)) continue;
      proj.x += dx;
      proj.y += dy;
      proj.traveled += len;
      if (proj.traveled >= proj.def.range - 1e-9) proj.active = false;
    }
  }

  /**
   * Resolve impactos ao longo de (x,y) → (x+dx, y+dy) pelo primeiro tempo de impacto.
   * Cobertura vence empate e bloqueia o que está atrás. Retorna false se o projétil foi destruído.
   */
  private resolveProjectileSegment(proj: Projectile, dx: number, dy: number, includeCover: boolean): boolean {
    const r = proj.def.projectileRadius;
    let coverT = Infinity;
    if (includeCover) {
      const hit = sweepCircleStatic(this.arena, proj.x, proj.y, dx, dy, r, this.cfg.combat.projectileBlockTags);
      if (hit) coverT = hit.t;
    }
    const hits: Array<{ t: number; e: Enemy }> = [];
    const er = this.cfg.enemy.radius;
    for (const e of this.enemies) {
      if (!isDamageable(e) || proj.hitIds.includes(e.id)) continue;
      const h = segmentHit(lineCircle(proj.x, proj.y, dx, dy, e.x, e.y, r + er));
      if (h && h.t < coverT) hits.push({ t: h.t, e });
    }
    hits.sort((a, b) => a.t - b.t || a.e.id - b.e.id);
    for (const { t, e } of hits) {
      if (!isDamageable(e)) continue;
      const base =
        proj.def.kind === 'pierce' && proj.hitIds.length > 0
          ? proj.def.damagePerProjectile * proj.def.secondTargetDamageMultiplier
          : proj.def.damagePerProjectile;
      proj.hitIds.push(e.id);
      this.damageEnemy(e, base, proj);
      if (proj.hitIds.length >= proj.def.maxDistinctTargetsPerProjectile) {
        proj.x += dx * t;
        proj.y += dy * t;
        proj.active = false;
        return false;
      }
    }
    if (coverT <= 1) {
      proj.x += dx * coverT;
      proj.y += dy * coverT;
      proj.active = false;
      return false;
    }
    return true;
  }

  private damageEnemy(e: Enemy, base: number, proj: Projectile): void {
    const c = this.cfg.combat;
    const amount = computeDamage(base, {
      instancePower: c.instancePower,
      elementMultiplier: c.physicalVsPhysicalMultiplier,
      armor: this.cfg.enemy.armor,
      phaseVulnerability: c.phaseVulnerability,
      criticalMultiplier: proj.critical ? c.criticalMultiplier : null,
    });
    e.health -= amount;
    this.emit({
      type: 'enemyDamaged',
      enemyId: e.id,
      amount,
      critical: proj.critical,
      health: Math.max(0, e.health),
      projectileId: proj.id,
      activationId: proj.activationId,
    });
    if (e.health <= 0) this.killEnemy(e);
  }

  /** DEAD prevalece: cancela ataque, remove o corpo e registra uma única cápsula por instância. */
  private killEnemy(e: Enemy): void {
    if (e.state === 'DEAD') return;
    e.state = 'DEAD';
    e.active = false;
    e.health = Math.min(0, e.health);
    this.killedTotal++;
    if (e.fromWave) this.waveKills++;
    this.emit({ type: 'enemyDied', enemyId: e.id, x: e.x, y: e.y, facing: e.facing });
    if (!this.rewardedEnemyIds.has(e.id)) {
      this.rewardedEnemyIds.add(e.id);
      this.spawnCapsule(e.x, e.y, e.id);
    }
  }

  // ---------------------------------------------------------------- inimigos

  private enemyBodies(exclude: Enemy | null): Body[] {
    const bodies: Body[] = [];
    for (const e of this.enemies) {
      if (e !== exclude && isDamageable(e)) bodies.push({ id: e.id, x: e.x, y: e.y, r: this.cfg.enemy.radius });
    }
    return bodies;
  }

  private readonly enemyCtx: EnemyContext = {
    time: 0,
    dt: 0,
    cfg: null as unknown as EnemyContext['cfg'],
    player: { x: 0, y: 0, r: 0, alive: false },
    canSee: (e) => !segmentBlocked(this.arena, e.x, e.y, this.player.x, this.player.y, this.cfg.combat.sightBlockTags),
    waypoint: (e, target) => this.waypoint(e, target),
    move: (e, dx, dy) => {
      const bodies = this.enemyBodies(e);
      if (this.player.alive) bodies.push({ id: PLAYER_BODY_ID, x: this.player.x, y: this.player.y, r: this.player.r });
      const next = moveCircle(this.arena, e, dx, dy, this.cfg.enemy.radius, this.cfg.combat.movementSolidTags, bodies, e.id, this.cfg.combat.clearanceEpsilon);
      e.x = next.x;
      e.y = next.y;
    },
    attack: (e, center, radius) => this.enemyAttack(e, center, radius),
    nextAttackId: () => this.nextAttackId++,
    onTelegraph: (e, center, radius) => this.emit({ type: 'enemyTelegraph', enemyId: e.id, x: center.x, y: center.y, radius }),
  };

  private waypoint(e: Enemy, target: Vec2): Vec2 {
    const r = this.cfg.enemy.radius;
    const tags = this.cfg.combat.movementSolidTags;
    const clear = (to: Vec2) => sweepCircleStatic(this.arena, e.x, e.y, to.x - e.x, to.y - e.y, r, tags) === null;
    if (clear(target)) return target;
    const path = findTilePath(this.arena, e, target);
    if (path.length === 0) return target;
    // Puxa a corda: o ponto mais adiante do caminho ainda em linha livre.
    for (let i = path.length - 1; i >= 0; i--) {
      const step = path[i];
      if (!step) continue;
      const c = tileCenter(this.arena, step.tx, step.ty);
      if (clear(c)) return c;
    }
    const first = path[0];
    return first ? tileCenter(this.arena, first.tx, first.ty) : target;
  }

  private enemyAttack(e: Enemy, center: Vec2, radius: number): AttackOutcome {
    const p = this.player;
    if (!p.alive) return 'miss';
    if (!circlesOverlap(center.x, center.y, radius, p.x, p.y, p.r)) return 'miss';
    if (segmentBlocked(this.arena, e.commitOrigin.x, e.commitOrigin.y, p.x, p.y, this.cfg.combat.projectileBlockTags)) return 'miss';
    this.emit({ type: 'enemyAttack', enemyId: e.id, attackId: e.attackId });
    return this.damagePlayer(this.cfg.enemy.damage, e.attackId, e.id);
  }

  private updateEnemies(): void {
    const ctx = this.enemyCtx;
    ctx.time = this.time;
    ctx.dt = this.dt;
    ctx.cfg = this.cfg.enemy;
    ctx.player.x = this.player.x;
    ctx.player.y = this.player.y;
    ctx.player.r = this.player.r;
    ctx.player.alive = this.player.alive;
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (e.state === 'SPAWN_WARNING') {
        this.updateSpawnWarning(e);
        continue;
      }
      updateEnemy(e, ctx);
      // A mordida pode ter matado P07 neste passo.
      ctx.player.alive = this.player.alive;
    }
  }

  private updateSpawnWarning(e: Enemy): void {
    e.stateElapsed += this.dt;
    const point: SpawnPoint = { id: e.spawnPointId ?? '', x: e.x, y: e.y };
    if (!this.isSpawnPointValid(point, e)) {
      // Jogador ocupou a reserva ou violou a distância: volta à fila, mesmo orçamento, sem loot.
      e.active = false;
      this.emit({ type: 'enemySpawnRescheduled', enemyId: e.id, spawnPointId: point.id });
      this.waves.requeue(point.id, this.time);
      return;
    }
    if (e.stateElapsed >= this.cfg.enemy.spawnWarningSeconds - TIME_EPS) {
      e.state = 'IDLE';
      e.stateElapsed = 0;
      this.materializedTotal++;
      this.emit({ type: 'enemyMaterialized', enemyId: e.id, x: e.x, y: e.y });
    }
  }

  private isSpawnPointValid(point: SpawnPoint, self: Enemy | null): boolean {
    const w = this.cfg.arena.waves;
    if (circleBlockedStatic(this.arena, point.x, point.y, this.cfg.enemy.radius, this.cfg.combat.movementSolidTags)) return false;
    const p = this.player;
    if (p.alive && dist(point.x, point.y, p.x, p.y) < w.minimumPlayerSpawnDistance) return false;
    for (const e of this.enemies) {
      if (!e.active || e === self || e.state === 'DEAD') continue;
      if (dist(point.x, point.y, e.x, e.y) < w.minimumEnemySpawnDistance) return false;
    }
    return true;
  }

  private allocEnemy(): Enemy | null {
    return this.enemies.find((e) => !e.active) ?? null;
  }

  private initEnemy(e: Enemy, x: number, y: number, state: 'SPAWN_WARNING' | 'IDLE', spawnPointId: string | null, fromWave: boolean): void {
    const fresh = createEnemySlot();
    Object.assign(e, fresh);
    e.id = this.nextEnemyId++;
    e.active = true;
    e.state = state;
    e.x = x;
    e.y = y;
    e.health = this.cfg.enemy.maxHealth;
    e.maxHealth = this.cfg.enemy.maxHealth;
    e.spawnPointId = spawnPointId;
    e.fromWave = fromWave;
    e.spawnOrder = this.spawnOrder++;
    e.repositionSide = e.spawnOrder % 2 === 0 ? 1 : -1;
    e.zigzagPhase = this.rng.next() * Math.PI * 2;
    e.facing = 4;
  }

  private readonly waveHost: WaveHost = createWaveHost(this, {
    isSpawnPointValid: (point) => this.isSpawnPointValid(point, null),
    waveThreatCount: () => this.enemies.filter((e) => e.active && e.fromWave).length,
    createWarning: (point) => {
      const e = this.allocEnemy();
      if (!e) return;
      this.initEnemy(e, point.x, point.y, 'SPAWN_WARNING', point.id, true);
      this.emit({ type: 'enemySpawnWarning', enemyId: e.id, x: point.x, y: point.y, spawnPointId: point.id });
    },
    onWaveStart: (wave, enemies) => this.emit({ type: 'waveStarted', waveIndex: wave, enemies }),
    onWaveCleared: (wave) => this.emit({ type: 'waveCleared', waveIndex: wave }),
    onLoot: () => this.emit({ type: 'lootStarted', waveIndex: this.waves.waveIndex + 1 }),
  });

  // ---------------------------------------------------------------- cápsulas

  private spawnCapsule(x: number, y: number, enemyId: number | null): number | null {
    const point = nearestFreePoint(this.arena, x, y, 0, this.cfg.combat.pickupBlockTags);
    if (!point) return null;
    let c = this.capsules.find((k) => !k.active);
    if (!c) {
      c = this.capsules.reduce((a, b) => (b.age > a.age ? b : a));
      this.emit({ type: 'capsuleExpired', capsuleId: c.id });
    }
    c.id = this.nextCapsuleId++;
    c.active = true;
    c.x = point.x;
    c.y = point.y;
    c.age = 0;
    c.bornTick = this.tick;
    c.enemyId = enemyId;
    this.emit({ type: 'capsuleSpawned', capsuleId: c.id, enemyId, x: c.x, y: c.y });
    return c.id;
  }

  private updateCapsules(): void {
    const p = this.player;
    const lifetime = this.cfg.ammunition.lifetimeActiveCombatSeconds;
    const countsTime = this.waves.phase !== 'loot';
    const pickR = this.cfg.player.pickupRadius;
    if (this.reserveFullSlot !== this.activeSlot) {
      this.reserveFullSlot = this.activeSlot;
      this.reserveFullNotified.clear();
    }
    for (const c of this.capsules) {
      if (!c.active) continue;
      if (countsTime && c.bornTick !== this.tick) c.age += this.dt;
      // Empate exato: expiração antes da coleta.
      if (c.age >= lifetime - TIME_EPS) {
        c.active = false;
        this.emit({ type: 'capsuleExpired', capsuleId: c.id });
        continue;
      }
      if (!p.alive) continue;
      if (
        distSq(p.x, p.y, c.x, c.y) > pickR * pickR ||
        segmentBlocked(this.arena, p.x, p.y, c.x, c.y, this.cfg.combat.pickupBlockTags)
      ) {
        this.reserveFullNotified.delete(c.id);
        continue;
      }
      const w = this.activeWeapon;
      if (!addReserve(w, this.cfg.ammunition.chargesPerCapsule)) {
        // Reserva cheia: a cápsula fica no chão; nunca vai ao carregador nem a outra arma.
        if (!this.reserveFullNotified.has(c.id)) {
          this.reserveFullNotified.add(c.id);
          this.emit({ type: 'capsuleRejectedReserveFull', capsuleId: c.id, slot: this.activeSlot });
        }
        continue;
      }
      this.reserveFullNotified.delete(c.id);
      c.active = false;
      this.emit({ type: 'capsuleCollected', slot: this.activeSlot, capsuleId: c.id, weaponId: w.def.id, reserve: w.reserve });
    }
  }

  // ---------------------------------------------------------------- eventos

  private emit(body: GameEventBody): void {
    this.pendingEvents.push({ ...body, tick: this.tick } as GameEvent);
  }

  private flushEvents(): void {
    const events = this.pendingEvents;
    if (events.length === 0) return;
    this.pendingEvents = [];
    for (const e of events) {
      this.eventLog.push({ ...e, index: this.eventIndex++ });
      if (this.eventLog.length > EVENT_LOG_SIZE) this.eventLog.shift();
    }
    for (const e of events) for (const l of this.eventListeners) l(e);
  }

  // ---------------------------------------------------------------- estado legível

  snapshot(): GameSnapshot {
    const p = this.player;
    const now = this.time;
    const d = this.cfg.player.dash;
    const weapons: WeaponView[] = this.weapons.map((w, slot) => ({
      slot,
      id: w.def.id,
      name: w.def.name,
      active: slot === this.activeSlot,
      magazine: w.magazine,
      magazineCapacity: w.def.magazineCapacity,
      reserve: w.reserve,
      reserveCapacity: w.def.reserveCapacity,
      cooldownRemaining: cooldownRemaining(w, now),
      reload: w.reload,
      reloadProgress: reloadProgress(w, now),
      reloadSeconds: w.def.reloadSeconds,
    }));
    const enemies: EnemyView[] = [];
    for (const e of this.enemies) {
      if (!e.active) continue;
      const area = e.state === 'TELEGRAPH' || e.state === 'ATTACK' ? attackCenter(e, this.cfg.enemy) : null;
      enemies.push({
        id: e.id,
        state: e.state,
        x: e.x,
        y: e.y,
        radius: this.cfg.enemy.radius,
        health: e.health,
        maxHealth: e.maxHealth,
        facing: e.facing,
        attackArea: area ? { x: area.x, y: area.y, radius: this.cfg.enemy.attack.radius } : null,
        stateProgress: enemyStateProgress(e, this.cfg.enemy),
        spawnPointId: e.spawnPointId,
        frozen: e.frozen,
      });
    }
    const projectiles: ProjectileView[] = [];
    for (const q of this.projectiles) {
      if (q.active) projectiles.push({ id: q.id, activationId: q.activationId, weaponId: q.def.id, x: q.x, y: q.y, angleDeg: q.angleDeg, traveled: q.traveled });
    }
    const capsules: CapsuleView[] = [];
    for (const c of this.capsules) {
      if (c.active) capsules.push({ id: c.id, x: c.x, y: c.y, ageSeconds: c.age, lifetimeSeconds: this.cfg.ammunition.lifetimeActiveCombatSeconds });
    }
    const wv = this.waves;
    return {
      contractVersion: CONTRACT_VERSION,
      seed: this.seed,
      tick: this.tick,
      timeSeconds: now,
      phase: this.phase,
      player: {
        x: p.x,
        y: p.y,
        radius: p.r,
        health: p.health,
        maxHealth: this.cfg.player.maxHealth,
        alive: p.alive,
        aimAngleDeg: p.aim.angleDeg,
        aimSector: p.aim.sector,
        legsDirection: p.legs,
        moving: p.moving,
        dashing: p.dashActive,
        dashCharges: p.dashCharges,
        dashMaxCharges: d.maxCharges,
        dashRechargeProgress: p.dashCharges < d.maxCharges ? Math.min(1, (now - p.dashRechargeStart) / d.rechargeSeconds) : 0,
        dashInvulnerable: this.isDashInvulnerable(),
        postDamageProtected: this.isPostDamageProtected(),
        healing: p.healing,
        healProgress: p.healing ? Math.min(1, (now - p.healStart) / this.cfg.player.healing.useSeconds) : 0,
        flasks: p.flasks,
        maxFlasks: this.cfg.player.healing.maxFlasks,
        activeWeaponSlot: this.activeSlot,
      },
      weapons,
      enemies,
      projectiles,
      capsules,
      wave: {
        phase: wv.phase,
        currentWave: wv.waveIndex + 1,
        totalWaves: wv.totalWaves,
        aliveEnemies: this.enemies.filter((e) => e.active && e.state !== 'SPAWN_WARNING').length,
        spawnWarnings: this.enemies.filter((e) => e.active && e.state === 'SPAWN_WARNING').length,
        pendingEmissions: wv.pending.length,
        nextWaveInSeconds: wv.nextWaveIn(),
        spawnedTotal: this.materializedTotal,
        killedTotal: this.killedTotal,
      },
    };
  }

  // ---------------------------------------------------------------- comandos de teste (QA / unidade)

  setPlayerPosition(x: number, y: number): boolean {
    const p = this.player;
    if (circleBlockedStatic(this.arena, x, y, p.r, this.cfg.combat.movementSolidTags)) return false;
    if (this.enemyBodies(null).some((b) => circlesOverlap(x, y, p.r, b.x, b.y, b.r))) return false;
    p.x = x;
    p.y = y;
    p.dashActive = false;
    return true;
  }

  setPlayerHealth(health: number): void {
    const p = this.player;
    if (!p.alive) return;
    p.health = Math.min(this.cfg.player.maxHealth, health);
    if (p.health <= 0) {
      this.killPlayer();
      this.flushEvents();
    }
  }

  /** Mira imediata (como se o cursor estivesse em x,y), sem esperar o próximo passo. */
  setAim(x: number, y: number): void {
    this.input.aimX = x;
    this.input.aimY = y;
    this.updateAimFromInput();
  }

  setWeaponAmmo(slot: number, magazine: number, reserve: number): void {
    const w = this.weapons[slot];
    if (!w) return;
    cancelReload(w);
    w.magazine = Math.max(0, Math.min(w.def.magazineCapacity, Math.floor(magazine)));
    w.reserve = Math.max(0, Math.min(w.def.reserveCapacity, Math.floor(reserve)));
  }

  setDashCharges(charges: number): void {
    const d = this.cfg.player.dash;
    this.player.dashCharges = Math.max(0, Math.min(d.maxCharges, Math.floor(charges)));
    this.player.dashRechargeStart = this.time;
  }

  setFlasks(flasks: number): void {
    this.player.flasks = Math.max(0, Math.min(this.cfg.player.healing.maxFlasks, Math.floor(flasks)));
  }

  setWavesEnabled(enabled: boolean): void {
    this.waves.setEnabled(enabled);
    if (!enabled) for (const e of this.enemies) if (e.active && e.fromWave && e.state === 'SPAWN_WARNING') e.active = false;
  }

  spawnTestEnemy(x: number, y: number, options: { health?: number; frozen?: boolean } = {}): number | null {
    if (circleBlockedStatic(this.arena, x, y, this.cfg.enemy.radius, this.cfg.combat.movementSolidTags)) return null;
    const e = this.allocEnemy();
    if (!e) return null;
    this.initEnemy(e, x, y, 'IDLE', null, false);
    if (options.health !== undefined) {
      e.health = options.health;
      e.maxHealth = options.health;
    }
    e.frozen = options.frozen ?? false;
    this.materializedTotal++;
    this.emit({ type: 'enemyMaterialized', enemyId: e.id, x, y });
    this.flushEvents();
    return e.id;
  }

  killTestEnemy(id: number): boolean {
    const e = this.enemies.find((k) => k.active && k.id === id);
    if (!e) return false;
    if (e.state === 'SPAWN_WARNING') e.active = false;
    else this.killEnemy(e);
    this.flushEvents();
    return true;
  }

  clearEnemies(): void {
    for (const e of this.enemies) e.active = false;
  }

  spawnTestCapsule(x: number, y: number): number | null {
    const id = this.spawnCapsule(x, y, null);
    this.flushEvents();
    return id;
  }
}

function createWaveHost(sim: Simulation, handlers: Omit<WaveHost, 'time' | 'spawnPoints'>): WaveHost {
  return {
    ...handlers,
    get time() {
      return sim.time;
    },
    get spawnPoints() {
      return sim.arena.spawnPoints;
    },
  };
}

function isDamageable(e: Enemy): boolean {
  return e.active && e.state !== 'SPAWN_WARNING' && e.state !== 'DEAD';
}

function emptyProjectile(def: WeaponDef): Projectile {
  return {
    id: 0,
    active: false,
    activationId: 0,
    slot: 0,
    def,
    x: 0,
    y: 0,
    dirX: 1,
    dirY: 0,
    angleDeg: 0,
    traveled: 0,
    hitIds: [],
    critical: false,
  };
}

export type { WeaponId };

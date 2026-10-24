// Simulação determinística da arena (Etapas 1 e 2), sem Phaser. Avança em passos fixos de 1/stepHz s.
// Ordem do passo (spec de combate + spec de sobrevivência, "Relógios e simultaneidade"):
//   mira → ações prioritárias (troca, R, dash, Q; E rejeitado/cancelado quando necessário) → disparo →
//   movimento → impactos/mortes → [P07 viva] expiração → corações → cápsulas → interação manual (E) →
//   confirmações (recarga, cura, cargas) → ondas.
// Dano letal vence qualquer benefício do mesmo passo; troca manual vem antes da conclusão da recarga e o
// coração antes da conclusão do frasco.
import type {
  CapsuleView,
  ComparisonCancelReason,
  CrateView,
  DamageContributor,
  DeathCause,
  EnemyView,
  GameEvent,
  GameEventBody,
  GamePhase,
  GameSnapshot,
  GroundWeaponView,
  HealInterruptReason,
  HeartView,
  InteractionView,
  ProjectileView,
  QaAction,
  QaSpawnWeaponOptions,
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
import { compareCandidates, grownCapacity, reachable, scatterPoints, type InteractionCandidate } from './pickups';
import { Rng } from './rng';
import { shoulderOf, solveShot } from './shotOrigin';
import {
  addReserve,
  cadenceReady,
  cancelReload,
  canStartReload,
  computeDamage,
  consumeShot,
  cooldownRemaining,
  createWeaponInstance,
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
  /** E segurado (nível). A borda de pressão chega como a ação 'interact'. */
  interact: boolean;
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
  key: string;
  source: 'enemy' | 'crate' | 'qa';
  x: number;
  y: number;
  /** Passos de combate ativo vividos (inteiro: limiares exatos, sem acúmulo de 1/60). */
  ageTicks: number;
  bornTick: number;
  /** Primeiro tick em que pode ser coletada (caixa: passo seguinte ao commit). */
  collectableTick: number;
  enemyId: number | null;
  crateId: string | null;
}

interface Heart {
  id: number;
  key: string;
  x: number;
  y: number;
  /** Passos de combate ativo vividos (inteiro: limiares exatos, sem acúmulo de 1/60). */
  ageTicks: number;
  bornTick: number;
  enemyId: number | null;
}

interface GroundWeapon {
  pickupId: string;
  instanceId: string;
  x: number;
  y: number;
}

interface Crate {
  instanceId: string;
  x: number;
  y: number;
  opened: boolean;
  capsuleIds: number[];
}

interface Comparison {
  pickupId: string;
  instanceId: string;
  slot: number;
  openedAt: number;
}

/** Nome do ataque de E001 na tela de morte (proposta de design/ui/etapa1-hud.md §7). */
const E001_ATTACK_NAME = 'Mordida';
/** Janela do "maior contribuinte de dano" (CONC sistemas/09, Morte e estatísticas). */
const DEATH_RECAP_WINDOW_SECONDS = 5;
const PROJECTILE_POOL_SIZE = 96;
const EVENT_LOG_SIZE = 1000;
const PLAYER_BODY_ID = -1;
/** Stream separada de críticos e da ordem visual (etapa2.json/hearts/rngStream). */
const HEART_RNG_STREAM = 'loot-heart';

/** FNV-1a de 32 bits: deriva a seed de uma stream nomeada sem consumir a stream principal. */
function streamSeed(seed: number, name: string): number {
  let h = 0x811c9dc5 ^ (seed >>> 0);
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export class Simulation {
  cfg: GameConfig;
  arena: Arena;
  readonly dt: number;

  seed = 0;
  tick = 0;
  paused = false;
  input: InputState = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, fire: false, interact: false };

  player!: PlayerState;
  /** Espaços do inventário (null = vazio). Os ocupados formam sempre um prefixo 0…n−1. */
  slots: Array<WeaponInstance | null> = [];
  activeSlot = 0;
  readonly enemies: Enemy[] = [];
  private readonly projectiles: Projectile[] = [];
  /** Registros vivos; nunca descartados por falta de espaço (O-01). */
  private capsules: Capsule[] = [];
  private hearts: Heart[] = [];
  capsuleCapacity = 0;
  heartCapacity = 0;
  /** Registro autoritativo por instanceId (espaço ou chão). */
  private readonly weaponRecords = new Map<string, WeaponInstance>();
  private usedInstanceIds = new Set<string>();
  private groundWeapons: GroundWeapon[] = [];
  private crates: Crate[] = [];
  private comparison: Comparison | null = null;
  /** Tick em que o hold de E começou a contar (inteiro: progresso e confirmação sem erro de 1/60). */
  private holdStart: number | null = null;
  /** Pressão consumida com E ainda segurado. */
  private requiresRelease = false;
  private pendingPress = false;
  waves!: WaveDirector;
  killedTotal = 0;
  materializedTotal = 0;

  /** Ajustes de teste (QA). Restauram o padrão no reinício. */
  criticalEnabled = true;
  playerInvulnerable = false;

  private rng!: Rng;
  private heartRng!: Rng;
  private heartRollOverrides: number[] = [];
  private actions: InputAction[] = [];
  private nextEnemyId = 1;
  private nextProjectileId = 1;
  private nextActivationId = 1;
  private nextCapsuleId = 1;
  private nextHeartId = 1;
  private nextQaId = 1;
  private nextAttackId = 1;
  private spawnOrder = 0;
  private rewardedEnemyIds = new Set<number>();
  private wasFireHeld = false;
  private lastFireBlocked = false;
  private assetErrorReported = new Set<string>();
  private damageLog: Array<DeathCause & { time: number }> = [];
  private lastHit: DeathCause | null = null;
  /** Abates de E001 de onda (a tela de morte compara com o total das ondas). */
  private waveKills = 0;
  /** Cápsulas já anunciadas como "reserva cheia" para a instância ativa atual. */
  private reserveFullNotified = new Set<number>();
  private reserveFullInstance = '';
  /** Corações já anunciados como "vida cheia" enquanto ao alcance. */
  private fullHealthNotified = new Set<number>();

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
    this.reset(seed);
  }

  /** Duração em passos inteiros (arredonda ao passo mais próximo; 30 s = 1800, 20 s = 1200, 0,5 s = 30). */
  ticksOf(seconds: number): number {
    return Math.round(seconds * this.cfg.stepHz);
  }

  get time(): number {
    return this.tick * this.dt;
  }

  /** Armas ocupando espaço, indexadas pelo espaço (prefixo). */
  get weapons(): WeaponInstance[] {
    const out: WeaponInstance[] = [];
    for (const w of this.slots) {
      if (!w) break;
      out.push(w);
    }
    return out;
  }

  get activeWeapon(): WeaponInstance {
    const w = this.slots[this.activeSlot];
    if (!w) throw new Error(`espaço ativo ${this.activeSlot} vazio`);
    return w;
  }

  get phase(): GamePhase {
    if (!this.player.alive) return 'dead';
    return this.paused ? 'paused' : 'running';
  }

  // ---------------------------------------------------------------- ciclo de vida

  /** Troca etapa/loadout. Só tem efeito real no reinício completo que deve seguir. */
  reconfigure(cfg: GameConfig): void {
    if (cfg.stepHz !== this.cfg.stepHz || cfg.enemy.sameTypeCap !== this.cfg.enemy.sameTypeCap) {
      throw new Error('reconfigure: passo fixo e pool de inimigos não podem mudar');
    }
    this.cfg = cfg;
    this.arena = buildArena(cfg);
  }

  /** Reinício explícito: recria o estado inicial e a seed (nova tentativa; caixas voltam fechadas). */
  reset(seed: number = this.seed || this.cfg.seed): void {
    const cfg = this.cfg;
    const sv = cfg.survival;
    this.seed = seed;
    this.rng = new Rng(seed);
    this.heartRng = new Rng(streamSeed(seed, HEART_RNG_STREAM));
    this.heartRollOverrides = [];
    this.tick = 0;
    this.paused = false;
    this.actions = [];
    this.input = { moveX: 0, moveY: 0, aimX: this.arena.playerSpawn.x, aimY: this.arena.playerSpawn.y, fire: false, interact: false };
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

    this.weaponRecords.clear();
    this.usedInstanceIds = new Set();
    this.slots = Array.from({ length: sv.slotCount }, () => null);
    for (const e of [...sv.loadout].sort((a, b) => a.slotIndex - b.slotIndex)) {
      const w = this.createRecord(e.instanceId, e.definitionId, e.magazine, e.reserve, { kind: 'slot', slotIndex: e.slotIndex });
      if (!w || e.slotIndex < 0 || e.slotIndex >= sv.slotCount || this.slots[e.slotIndex]) throw new Error(`loadout inválido: ${e.instanceId}`);
      this.slots[e.slotIndex] = w;
    }
    if (this.weapons.length !== this.slots.filter(Boolean).length || !this.slots[0]) throw new Error('loadout: espaços ocupados devem formar um prefixo');
    this.activeSlot = this.slots[sv.initialActiveSlot] ? sv.initialActiveSlot : 0;
    this.groundWeapons = [];
    for (const g of sv.groundWeapons) {
      const w = this.createRecord(g.instanceId, g.definitionId, g.magazine, g.reserve, { kind: 'ground', position: { ...g.position } });
      if (!w) throw new Error(`arma do chão inválida: ${g.instanceId}`);
      this.groundWeapons.push({ pickupId: g.pickupId, instanceId: g.instanceId, x: g.position.x, y: g.position.y });
    }
    this.crates = sv.crates.map((c) => ({ instanceId: c.instanceId, x: c.position.x, y: c.position.y, opened: false, capsuleIds: [] }));
    this.comparison = null;
    this.holdStart = null;
    this.requiresRelease = false;
    this.pendingPress = false;

    for (const e of this.enemies) e.active = false;
    for (const p of this.projectiles) p.active = false;
    this.capsules = [];
    this.hearts = [];
    this.capsuleCapacity = sv.capsules.poolInitialCapacity;
    this.heartCapacity = sv.capsules.poolInitialCapacity;
    this.waves = new WaveDirector(cfg.arena.waves);
    this.killedTotal = 0;
    this.materializedTotal = 0;
    this.nextEnemyId = 1;
    this.nextProjectileId = 1;
    this.nextActivationId = 1;
    this.nextCapsuleId = 1;
    this.nextHeartId = 1;
    this.nextQaId = 1;
    this.nextAttackId = 1;
    this.spawnOrder = 0;
    this.rewardedEnemyIds = new Set();
    this.wasFireHeld = false;
    this.lastFireBlocked = false;
    this.assetErrorReported = new Set();
    this.damageLog = [];
    this.lastHit = null;
    this.waveKills = 0;
    this.reserveFullNotified = new Set();
    this.reserveFullInstance = '';
    this.fullHealthNotified = new Set();
    this.pendingEvents = [];
    this.emit({ type: 'restarted', seed });
    this.flushEvents();
  }

  /** reason 'escape': a pausa veio do Esc do jogo (cancela a comparação com esse motivo). */
  setPaused(paused: boolean, reason: 'pause' | 'escape' = 'pause'): void {
    if (this.paused === paused) return;
    if (paused) this.cancelInteraction(reason);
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
      if (this.actions.includes('interact')) this.emit({ type: 'interactionRejected', reason: 'dead' });
      this.actions.length = 0;
    }
    this.updatePlayerMovement();
    this.updateProjectiles();
    this.updateEnemies();
    if (p.alive) {
      this.updatePickups();
      this.updateInteraction();
      this.confirmTimers();
    }
    if (!this.input.interact) this.requiresRelease = false;
    this.waves.update(this.waveHost, this.dt);
    this.flushEvents();
  }

  // ---------------------------------------------------------------- entrada e ações

  /** Referência da mira: ombro lógico (Etapa 2, D-019) ou pés (fixture da Etapa 1). */
  aimReference(): Vec2 {
    const p = this.player;
    const origin = this.cfg.survival.shotOrigin;
    return origin ? shoulderOf(p, origin) : { x: p.x, y: p.y };
  }

  private updateAimFromInput(): void {
    const p = this.player;
    p.aim = updateAim(p.aim, this.aimReference(), { x: this.input.aimX, y: this.input.aimY }, this.cfg.aim);
  }

  private processActions(): void {
    const actions = this.actions;
    this.actions = [];
    for (const a of actions) {
      switch (a) {
        case 'weapon-1':
        case 'weapon-2':
        case 'weapon-3':
          this.selectSlot(Number(a.slice(-1)) - 1);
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
        case 'interact':
          this.pendingPress = true;
          break;
      }
    }
    // Ações prioritárias já resolvidas: E durante dash/cura é rejeitado sem fila (não espera o fim do estado).
    if (this.pendingPress) {
      const p = this.player;
      const reason = p.dashActive ? 'dash' : p.healing ? 'heal' : null;
      if (reason) {
        this.pendingPress = false;
        this.requiresRelease = this.input.interact;
        this.cancelInteraction(reason === 'dash' ? 'dash-start' : 'heal-start');
        this.emit({ type: 'interactionRejected', reason });
      }
    }
  }

  private selectSlot(slot: number): void {
    if (slot < 0 || slot >= this.slots.length) return;
    if (!this.slots[slot]) {
      // Espaço vazio: não muda a ativa, não cria arma, não dá carga.
      this.emit({ type: 'emptySlotSelected', slot });
      return;
    }
    this.switchWeapon(slot);
  }

  private switchWeapon(slot: number): void {
    if (slot === this.activeSlot || slot < 0 || !this.slots[slot]) return;
    const from = this.activeSlot;
    this.cancelInteraction('active-slot-change');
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
    this.cancelInteraction('dash-start');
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
    this.cancelInteraction('heal-start');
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
    let muzzle: Vec2;
    let angle: number;
    const origin = this.cfg.survival.shotOrigin;
    if (origin) {
      const sol = solveShot({ feet: p, cursor: { x: this.input.aimX, y: this.input.aimY }, aim: p.aim, weaponId: w.def.id }, origin, this.cfg.aim);
      if (!sol.ok) {
        // Anchor ausente: erro explícito de recurso, sem voltar ao emissor da Etapa 1 e sem gastar carga.
        const resource = `medidas-canos/${w.def.id}/d${p.aim.sector}`;
        if (!this.assetErrorReported.has(resource)) {
          this.assetErrorReported.add(resource);
          this.emit({ type: 'assetError', resource, detail: 'bocaArma de disparo/f00 ausente: tiro rejeitado' });
        }
        return;
      }
      muzzle = sol.muzzle;
      angle = sol.angleDeg;
    } else {
      muzzle = this.muzzlePoint();
      angle = p.aim.angleDeg;
    }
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

  /** Fixture da Etapa 1: pés + vetor de mira × forwardOffset (ver relatório T05). */
  muzzlePoint(): Vec2 {
    const p = this.player;
    const dir = dirFromDeg(p.aim.angleDeg);
    const off = this.cfg.combat.muzzleForwardOffset;
    return { x: p.x + dir.x * off, y: p.y + dir.y * off };
  }

  /** Origem do próximo disparo da arma ativa no setor atual (null = anchor ausente). */
  currentMuzzle(): Vec2 | null {
    const origin = this.cfg.survival.shotOrigin;
    if (!origin) return this.muzzlePoint();
    const w = this.slots[this.activeSlot];
    const off = w ? origin.muzzleFromFeet[w.def.id][this.player.aim.sector] : null;
    return off ? { x: this.player.x + off.x, y: this.player.y + off.y } : null;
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
    // Dano não letal não cancela a comparação nem o hold (etapa2.json/interaction/damageCancelsHold).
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
    this.cancelInteraction('death');
    this.pendingPress = false;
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

  /** Confirmações após impactos, pickups e E: recarga, cura e cargas de dash (morte já prevaleceu). */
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
        // Inclui o caso de um coração ter completado a vida durante o uso: cancela sem consumir frasco.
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
    if (this.cfg.survival.shotOrigin) {
      // D-019: o projétil nasce no cano; o segmento pés → cano só validou cobertura e não causa dano.
      proj.x = muzzle.x;
      proj.y = muzzle.y;
      return;
    }
    // Etapa 1: trecho pés → cano já foi validado contra cobertura; ainda pode atingir E001 colado no jogador.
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

  /** DEAD prevalece: cancela ataque, remove o corpo e recompensa uma única vez por instância (cápsula + rolagem de coração). */
  private killEnemy(e: Enemy): void {
    if (e.state === 'DEAD') return;
    e.state = 'DEAD';
    e.active = false;
    e.health = Math.min(0, e.health);
    this.killedTotal++;
    if (e.fromWave) this.waveKills++;
    this.emit({ type: 'enemyDied', enemyId: e.id, x: e.x, y: e.y, facing: e.facing });
    if (this.rewardedEnemyIds.has(e.id)) return;
    this.rewardedEnemyIds.add(e.id);
    // Morte elegível: o ponto dos pés de E001 é sempre chão válido; se não for, o centro livre mais próximo.
    const point = nearestFreePoint(this.arena, e.x, e.y, 0, this.cfg.combat.pickupBlockTags) ?? { x: e.x, y: e.y };
    this.addCapsule(point.x, point.y, { source: 'enemy', key: `enemy-${e.id}`, enemyId: e.id, crateId: null, collectableTick: this.tick });
    const hearts = this.cfg.survival.hearts;
    if (hearts.dropChance > 0 && hearts.enemyClass !== '') {
      // Uma rolagem independente por morte, na stream loot-heart; a deduplicação acima impede rerrolar.
      if (this.nextHeartRoll() < hearts.dropChance) this.addHeart(point.x, point.y, e.id, `enemy-${e.id}`);
    }
  }

  private nextHeartRoll(): number {
    const forced = this.heartRollOverrides.shift();
    return forced ?? this.heartRng.next();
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

  // ---------------------------------------------------------------- pickups: registros e pools

  /** Garante capacidade para `needed` registros vivos, crescendo por fator (sem teto, sem evicção). */
  private ensureCapacity(pool: 'capsule' | 'heart', needed: number): void {
    const factor = this.cfg.survival.capsules.poolGrowthFactor;
    const current = pool === 'capsule' ? this.capsuleCapacity : this.heartCapacity;
    const next = grownCapacity(current, needed, factor);
    if (next === current) return;
    if (pool === 'capsule') this.capsuleCapacity = next;
    else this.heartCapacity = next;
    this.emit({ type: 'pickupPoolGrown', pool, capacity: next });
  }

  private addCapsule(
    x: number,
    y: number,
    meta: { source: Capsule['source']; key: string; enemyId: number | null; crateId: string | null; collectableTick: number },
  ): number {
    this.ensureCapacity('capsule', this.capsules.length + 1);
    const c: Capsule = { id: this.nextCapsuleId++, x, y, ageTicks: 0, bornTick: this.tick, ...meta };
    this.capsules.push(c);
    this.emit({ type: 'capsuleSpawned', capsuleId: c.id, enemyId: c.enemyId, x, y, key: c.key, source: c.source, crateId: c.crateId });
    return c.id;
  }

  private addHeart(x: number, y: number, enemyId: number | null, key: string): number {
    this.ensureCapacity('heart', this.hearts.length + 1);
    const h: Heart = { id: this.nextHeartId++, key, x, y, ageTicks: 0, bornTick: this.tick, enemyId };
    this.hearts.push(h);
    this.emit({ type: 'heartSpawned', heartId: h.id, enemyId, x, y });
    return h.id;
  }

  private createRecord(
    instanceId: string,
    definitionId: WeaponId,
    magazine: number,
    reserve: number,
    location: WeaponInstance['location'],
    affixes?: readonly unknown[],
  ): WeaponInstance | null {
    if (this.usedInstanceIds.has(instanceId)) return null;
    const sv = this.cfg.survival;
    const meta = sv.weaponMeta[definitionId];
    if (!sv.allowedRarities.includes(meta.rarity) || meta.upgradeLevel < sv.upgradeMinimum || meta.upgradeLevel > sv.upgradeMaximum) return null;
    const w = createWeaponInstance({
      instanceId,
      def: this.cfg.weapons[definitionId],
      meta,
      magazine,
      reserve,
      location,
      nextActivationAt: sv.defaultNextActivationAt,
      ...(affixes ? { affixes } : {}),
    });
    if (!w) return null;
    this.usedInstanceIds.add(instanceId);
    this.weaponRecords.set(instanceId, w);
    return w;
  }

  // ---------------------------------------------------------------- pickups: expiração e coleta automática

  /** Expiração → corações → cápsulas, por ID estável (ordem de criação). Só com P07 viva. */
  private updatePickups(): void {
    const p = this.player;
    const sv = this.cfg.survival;
    // Idade pelo estado no início do passo (as ondas só avançam no fim): LOOT congela a partir do passo seguinte.
    const countsTime = this.waves.phase !== 'loot';
    const age = <T extends { ageTicks: number; bornTick: number }>(item: T): void => {
      if (countsTime && item.bornTick !== this.tick) item.ageTicks++;
    };

    const capLife = this.ticksOf(sv.capsules.lifetimeSeconds);
    this.capsules = this.capsules.filter((c) => {
      age(c);
      if (c.ageTicks < capLife) return true;
      this.emit({ type: 'capsuleExpired', capsuleId: c.id });
      return false;
    });
    const heartLife = this.ticksOf(sv.hearts.lifetimeSeconds);
    this.hearts = this.hearts.filter((h) => {
      age(h);
      if (h.ageTicks < heartLife) return true;
      this.emit({ type: 'heartExpired', heartId: h.id });
      return false;
    });

    // Corações: só com vida faltando; aplica min(10, máx − atual) e consome uma vez. Vida cheia: fica no chão.
    const max = this.cfg.player.maxHealth;
    const tags = this.cfg.combat.pickupBlockTags;
    this.hearts = this.hearts.filter((h) => {
      if (reachable(this.arena, p, h, sv.hearts.pickupRadius, tags) === null) {
        this.fullHealthNotified.delete(h.id);
        return true;
      }
      if (p.health >= max) {
        if (!this.fullHealthNotified.has(h.id)) {
          this.fullHealthNotified.add(h.id);
          this.emit({ type: 'heartRejectedFullHealth', heartId: h.id });
        }
        return true;
      }
      const healed = Math.min(sv.hearts.health, max - p.health);
      p.health += healed;
      this.fullHealthNotified.delete(h.id);
      this.emit({ type: 'heartCollected', heartId: h.id, healed, health: p.health });
      return false;
    });

    // Cápsulas: uma carga para a reserva da ativa no instante da coleta; reserva cheia = fica no chão.
    const w = this.activeWeapon;
    if (this.reserveFullInstance !== w.instanceId) {
      this.reserveFullInstance = w.instanceId;
      this.reserveFullNotified.clear();
    }
    const pickR = sv.capsules.pickupRadius;
    this.capsules = this.capsules.filter((c) => {
      if (this.tick < c.collectableTick) return true;
      if (distSq(p.x, p.y, c.x, c.y) > pickR * pickR || segmentBlocked(this.arena, p.x, p.y, c.x, c.y, tags)) {
        this.reserveFullNotified.delete(c.id);
        return true;
      }
      if (!addReserve(w, this.cfg.ammunition.chargesPerCapsule)) {
        // Nunca vai ao carregador nem a outra arma.
        if (!this.reserveFullNotified.has(c.id)) {
          this.reserveFullNotified.add(c.id);
          this.emit({ type: 'capsuleRejectedReserveFull', capsuleId: c.id, slot: this.activeSlot });
        }
        return true;
      }
      this.reserveFullNotified.delete(c.id);
      this.emit({ type: 'capsuleCollected', slot: this.activeSlot, capsuleId: c.id, weaponId: w.def.id, reserve: w.reserve });
      return false;
    });
  }

  // ---------------------------------------------------------------- interação manual (E)

  /** Candidatos a E ao alcance, já ordenados (o primeiro é o alvo único). */
  interactionCandidates(): InteractionCandidate[] {
    const p = this.player;
    const r = this.cfg.survival.interaction.radius;
    const tags = this.cfg.combat.pickupBlockTags;
    const out: InteractionCandidate[] = [];
    for (const g of this.groundWeapons) {
      const d = reachable(this.arena, p, g, r, tags);
      if (d !== null) out.push({ kind: 'weapon', id: g.instanceId, pickupId: g.pickupId, x: g.x, y: g.y, distance: d });
    }
    for (const c of this.crates) {
      if (c.opened) continue;
      const d = reachable(this.arena, p, c, r, tags);
      if (d !== null) out.push({ kind: 'crate', id: c.instanceId, pickupId: null, x: c.x, y: c.y, distance: d });
    }
    return out.sort(compareCandidates);
  }

  /** Alvo exibido: o travado pela comparação, senão o melhor candidato. */
  interactionTarget(): InteractionCandidate | null {
    const c = this.comparison;
    if (c) {
      const g = this.groundWeapons.find((k) => k.instanceId === c.instanceId);
      return g ? { kind: 'weapon', id: g.instanceId, pickupId: g.pickupId, x: g.x, y: g.y, distance: dist(this.player.x, this.player.y, g.x, g.y) } : null;
    }
    if (!this.player.alive) return null;
    return this.interactionCandidates()[0] ?? null;
  }

  private freeSlot(): number {
    return this.slots.findIndex((s) => s === null);
  }

  /** Cancela comparação e hold; exige soltar E se ainda estiver segurado. */
  private cancelInteraction(reason: ComparisonCancelReason): void {
    if (this.holdStart !== null || this.comparison) this.requiresRelease = this.input.interact;
    this.holdStart = null;
    const c = this.comparison;
    if (!c) return;
    this.comparison = null;
    this.emit({ type: 'comparisonCancelled', reason, pickupId: c.pickupId });
  }

  private comparisonInvalid(c: Comparison): ComparisonCancelReason | null {
    const g = this.groundWeapons.find((k) => k.instanceId === c.instanceId);
    if (!g || this.freeSlot() !== -1 || !this.slots[c.slot]) return 'target-invalid';
    if (this.activeSlot !== c.slot) return 'active-slot-change';
    const p = this.player;
    if (dist(p.x, p.y, g.x, g.y) > this.cfg.survival.interaction.radius + 1e-9) return 'out-of-range';
    if (segmentBlocked(this.arena, p.x, p.y, g.x, g.y, this.cfg.combat.pickupBlockTags)) return 'line-of-sight-lost';
    return null;
  }

  private holdProgress(): number {
    if (this.holdStart === null) return 0;
    const hold = this.cfg.survival.interaction.confirmHoldSeconds;
    const holdTicks = this.ticksOf(hold);
    return holdTicks > 0 ? Math.max(0, Math.min(1, (this.tick - this.holdStart) / holdTicks)) : 1;
  }

  private updateInteraction(): void {
    const now = this.time;
    const c0 = this.comparison;
    if (c0) {
      const reason = this.comparisonInvalid(c0);
      if (reason) this.cancelInteraction(reason);
    }
    if (!this.input.interact && this.holdStart !== null) {
      const progress = this.holdProgress();
      this.holdStart = null;
      if (this.comparison) this.emit({ type: 'interactionHoldReleased', pickupId: this.comparison.pickupId, progress });
    }
    if (this.pendingPress) {
      this.pendingPress = false;
      const c = this.comparison;
      if (c) {
        // Nova pressão com o painel aberto e alvo válido: conta do zero, mesmo alvo travado.
        if (this.input.interact && this.holdStart === null) {
          this.holdStart = this.tick;
          this.emit({ type: 'interactionHoldStarted', pickupId: c.pickupId });
        }
      } else {
        this.pressInteract();
      }
    }
    const c = this.comparison;
    if (c && this.holdStart !== null && this.tick - this.holdStart >= this.ticksOf(this.cfg.survival.interaction.confirmHoldSeconds)) {
      this.commitReplacement(c);
    }
  }

  private pressInteract(): void {
    const target = this.interactionCandidates()[0];
    if (!target) {
      this.emit({ type: 'interactionRejected', reason: 'no-target' });
      return;
    }
    if (target.kind === 'crate') {
      const crate = this.crates.find((k) => k.instanceId === target.id);
      if (crate) this.openCrate(crate);
      this.requiresRelease = this.input.interact;
      return;
    }
    const g = this.groundWeapons.find((k) => k.instanceId === target.id);
    if (!g) return;
    const free = this.freeSlot();
    if (free !== -1) {
      this.pickupToSlot(g, free);
      this.requiresRelease = this.input.interact;
      return;
    }
    this.comparison = { pickupId: g.pickupId, instanceId: g.instanceId, slot: this.activeSlot, openedAt: this.time };
    this.emit({ type: 'comparisonOpened', pickupId: g.pickupId, slot: this.activeSlot, instanceId: g.instanceId });
    if (this.input.interact) {
      this.holdStart = this.tick;
      this.emit({ type: 'interactionHoldStarted', pickupId: g.pickupId });
    }
  }

  /** Espaço livre: recolhe para o menor espaço vazio e equipa; a anterior fica no seu espaço. */
  private pickupToSlot(g: GroundWeapon, slot: number): void {
    const incoming = this.weaponRecords.get(g.instanceId);
    if (!incoming) return;
    const from = this.activeSlot;
    this.cancelActiveReload('weapon-transfer');
    // Commit único: sai do chão e entra no espaço.
    this.groundWeapons = this.groundWeapons.filter((k) => k !== g);
    incoming.location = { kind: 'slot', slotIndex: slot };
    this.slots[slot] = incoming;
    this.activeSlot = slot;
    this.emit({ type: 'weaponPickedUp', slot, instanceId: incoming.instanceId, definitionId: incoming.def.id, pickupId: g.pickupId });
    this.emit({ type: 'weaponSwitched', from, to: slot, weaponId: incoming.def.id });
  }

  /** Substituição atômica: a selecionada vai ao ponto do pickup; a recebida ocupa o mesmo espaço e fica ativa. */
  private commitReplacement(c: Comparison): void {
    const p = this.player;
    const invalid = !p.alive || p.dashActive || p.healing ? 'target-invalid' : this.comparisonInvalid(c);
    if (invalid) {
      this.cancelInteraction(invalid);
      return;
    }
    const g = this.groundWeapons.find((k) => k.instanceId === c.instanceId);
    const incoming = this.weaponRecords.get(c.instanceId);
    const outgoing = this.slots[c.slot];
    if (!g || !incoming || !outgoing) {
      this.cancelInteraction('target-invalid');
      return;
    }
    // Cancela a recarga não concluída antes de qualquer evento de munição do passo (sem metade transferida).
    if (cancelReload(outgoing)) this.emit({ type: 'reloadCancelled', slot: c.slot, reason: 'weapon-transfer' });
    const position = { x: g.x, y: g.y };
    const droppedPickupId = `ground-${outgoing.instanceId}`;
    outgoing.location = { kind: 'ground', position: { ...position } };
    incoming.location = { kind: 'slot', slotIndex: c.slot };
    this.slots[c.slot] = incoming;
    this.groundWeapons = this.groundWeapons.map((k) => (k === g ? { pickupId: droppedPickupId, instanceId: outgoing.instanceId, x: position.x, y: position.y } : k));
    this.comparison = null;
    this.holdStart = null;
    // Uma transação por pressão: a arma largada no mesmo ponto só volta com nova soltura e pressão.
    this.requiresRelease = this.input.interact;
    this.emit({
      type: 'weaponReplaced',
      slot: c.slot,
      pickedInstanceId: incoming.instanceId,
      pickedDefinitionId: incoming.def.id,
      droppedInstanceId: outgoing.instanceId,
      droppedDefinitionId: outgoing.def.id,
      droppedPickupId,
      position,
    });
  }

  /** Commit único: reserva o lote, cria as seis cápsulas físicas e marca a caixa aberta. */
  private openCrate(crate: Crate): void {
    if (crate.opened) return;
    const sv = this.cfg.survival;
    const angles = sv.supplies.scatterAnglesDegrees;
    const points = scatterPoints(this.arena, crate, sv.supplies.scatterRadius, angles, this.cfg.combat.pickupBlockTags);
    if (points.length !== sv.supplies.capsulesPerCrate) {
      // Falha antes de reservar o lote: a caixa continua fechada.
      this.emit({ type: 'assetError', resource: `supplies/${crate.instanceId}`, detail: 'ângulos de espalhamento ≠ cápsulas por caixa' });
      return;
    }
    this.ensureCapacity('capsule', this.capsules.length + points.length);
    const ids: number[] = [];
    const keys: string[] = [];
    points.forEach((pt, i) => {
      const key = `${crate.instanceId}:${i}`;
      ids.push(this.addCapsule(pt.x, pt.y, { source: 'crate', key, enemyId: null, crateId: crate.instanceId, collectableTick: this.tick + 1 }));
      keys.push(key);
    });
    crate.opened = true;
    crate.capsuleIds = ids;
    this.emit({ type: 'crateOpened', crateId: crate.instanceId, x: crate.x, y: crate.y, capsuleIds: ids, capsuleKeys: keys });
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

  /** Total de cargas existentes (espaços + chão + cápsulas físicas): só tiro e expiração o reduzem. */
  totalCharges(): number {
    let n = this.capsules.length * this.cfg.ammunition.chargesPerCapsule;
    for (const w of this.weaponRecords.values()) n += w.magazine + w.reserve;
    return n;
  }

  weaponRecord(instanceId: string): WeaponInstance | undefined {
    return this.weaponRecords.get(instanceId);
  }

  private weaponIdentity(w: WeaponInstance, now: number): Omit<WeaponView, 'slot' | 'active' | 'reload' | 'reloadProgress'> {
    return {
      id: w.def.id,
      instanceId: w.instanceId,
      family: w.family,
      element: w.element,
      rarity: w.rarity,
      upgradeLevel: w.upgradeLevel,
      affixes: [...w.affixes],
      nextActivationAt: w.readyAt,
      name: w.def.name,
      magazine: w.magazine,
      magazineCapacity: w.def.magazineCapacity,
      reserve: w.reserve,
      reserveCapacity: w.def.reserveCapacity,
      cooldownRemaining: cooldownRemaining(w, now),
      reloadSeconds: w.def.reloadSeconds,
    };
  }

  snapshot(): GameSnapshot {
    const p = this.player;
    const now = this.time;
    const d = this.cfg.player.dash;
    const sv = this.cfg.survival;
    const slots: Array<WeaponView | null> = this.slots.map((w, slot) =>
      w ? { slot, active: slot === this.activeSlot, reload: w.reload, reloadProgress: reloadProgress(w, now), ...this.weaponIdentity(w, now) } : null,
    );
    const weapons = slots.filter((w): w is WeaponView => w !== null);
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
    const capsules: CapsuleView[] = this.capsules.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      ageSeconds: c.ageTicks / this.cfg.stepHz,
      lifetimeSeconds: sv.capsules.lifetimeSeconds,
      remainingSeconds: Math.max(0, this.ticksOf(sv.capsules.lifetimeSeconds) - c.ageTicks) / this.cfg.stepHz,
      key: c.key,
      source: c.source,
      enemyId: c.enemyId,
      crateId: c.crateId,
      collectableFromTick: c.collectableTick,
    }));
    const hearts: HeartView[] = this.hearts.map((h) => ({
      id: h.id,
      key: h.key,
      x: h.x,
      y: h.y,
      health: sv.hearts.health,
      ageSeconds: h.ageTicks / this.cfg.stepHz,
      lifetimeSeconds: sv.hearts.lifetimeSeconds,
      remainingSeconds: Math.max(0, this.ticksOf(sv.hearts.lifetimeSeconds) - h.ageTicks) / this.cfg.stepHz,
      enemyId: h.enemyId,
    }));
    const groundWeapons: GroundWeaponView[] = [];
    for (const g of this.groundWeapons) {
      const w = this.weaponRecords.get(g.instanceId);
      if (w) groundWeapons.push({ pickupId: g.pickupId, x: g.x, y: g.y, ...this.weaponIdentity(w, now) });
    }
    const crates: CrateView[] = this.crates.map((c) => ({ instanceId: c.instanceId, x: c.x, y: c.y, opened: c.opened, capsuleIds: [...c.capsuleIds] }));
    const target = this.interactionTarget();
    const interaction: InteractionView = {
      target: target ? { kind: target.kind, id: target.id, pickupId: target.pickupId, x: target.x, y: target.y, distance: target.distance } : null,
      comparison: this.comparison ? { ...this.comparison } : null,
      held: this.input.interact,
      requiresRelease: this.requiresRelease,
      holdActive: this.holdStart !== null,
      holdStartedAt: this.holdStart === null ? null : this.holdStart * this.dt,
      holdProgress: this.holdProgress(),
      holdSeconds: sv.interaction.confirmHoldSeconds,
    };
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
        aimReference: this.aimReference(),
        muzzle: this.currentMuzzle(),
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
      stage: this.cfg.stage,
      loadout: sv.labLoadout ? 'lab' : 'normal',
      slotCount: sv.slotCount,
      slots,
      groundWeapons,
      crates,
      hearts,
      interaction,
      capsulePool: { capacity: this.capsuleCapacity, live: this.capsules.length },
      heartPool: { capacity: this.heartCapacity, live: this.hearts.length },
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
    const w = this.slots[slot];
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

  private pickupPointValid(x: number, y: number): boolean {
    return Number.isFinite(x) && Number.isFinite(y) && !circleBlockedStatic(this.arena, x, y, 0, this.cfg.combat.pickupBlockTags);
  }

  /** Cápsula de teste (não é morte elegível). Ponto inválido vai ao centro livre mais próximo. */
  spawnTestCapsule(x: number, y: number): number | null {
    const point = nearestFreePoint(this.arena, x, y, 0, this.cfg.combat.pickupBlockTags);
    if (!point) return null;
    const id = this.addCapsule(point.x, point.y, { source: 'qa', key: `qa-${this.nextQaId++}`, enemyId: null, crateId: null, collectableTick: this.tick });
    this.flushEvents();
    return id;
  }

  spawnTestWeapon(x: number, y: number, options: QaSpawnWeaponOptions): string | null {
    if (!this.pickupPointValid(x, y) || !(options.definitionId in this.cfg.weapons)) return null;
    const def = this.cfg.weapons[options.definitionId];
    const instanceId = options.instanceId ?? `qa-w${this.nextQaId++}`;
    const w = this.createRecord(
      instanceId,
      options.definitionId,
      options.magazine ?? def.initialMagazine,
      options.reserve ?? def.initialReserve,
      { kind: 'ground', position: { x, y } },
      options.affixes ? [...options.affixes] : undefined,
    );
    if (!w) return null;
    this.groundWeapons.push({ pickupId: `ground-${instanceId}`, instanceId, x, y });
    return instanceId;
  }

  spawnTestCrate(x: number, y: number, options: { instanceId?: string } = {}): string | null {
    if (!this.pickupPointValid(x, y)) return null;
    const instanceId = options.instanceId ?? `qa-crate-${this.nextQaId++}`;
    if (this.crates.some((c) => c.instanceId === instanceId)) return null;
    this.crates.push({ instanceId, x, y, opened: false, capsuleIds: [] });
    return instanceId;
  }

  spawnTestHeart(x: number, y: number): number | null {
    if (!this.pickupPointValid(x, y)) return null;
    const id = this.addHeart(x, y, null, `qa-${this.nextQaId++}`);
    this.flushEvents();
    return id;
  }

  setNextHeartRolls(values: number[]): void {
    this.heartRollOverrides = values.filter((v) => Number.isFinite(v));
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

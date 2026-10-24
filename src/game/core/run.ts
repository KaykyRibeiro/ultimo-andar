// Etapa 3 — ciclo da tentativa (design/etapa3/spec-ciclo.md). Estende a simulação das Etapas 1–2 sem mudar
// o comportamento delas: com cfg.stage 1 ou 2 toda sobrescrita delega à base.
//
// Ordem do passo (stage 3):
//   mira → ações (confirmar/cancelar, troca, R, dash, Q, E) → disparo → movimento → projéteis aliados →
//   inimigos da sala → B001 (chave, resíduo, ataques) → fios → [resolução: boss morto + P07 viva no mesmo passo]
//   → [P07 viva] expiração → corações → cápsulas → moedas → E → confirmações → encontro da sala → reforços →
//   relógio do andar → transição pendente (uma por vez).
// Todo dano do passo é resolvido antes de validar a vitória: morte simultânea nunca vira recompensa.
import type {
  BossStateName,
  CabinVisitView,
  CoinView,
  ConfirmationKind,
  DeathSummary,
  DoorView,
  EconomicTxKind,
  FlowState,
  LedgerKind,
  ServiceKind,
  TransactionEffects,
  TransactionRejectReason,
  TransactionRequest,
  TransactionResult,
  GameEventBody,
  GameSnapshot,
  QaGenerateMapResult,
  RestoreResult,
  RunEnvelope,
  RunPayload,
  RunStatus,
  QaValidationReport,
  RoomEncounterPhase,
  RunView,
  Vec2,
  WeaponId,
  WireView,
} from '../../shared/contract';
import type { GameConfig, RunData, SolidTag } from '../config';
import { ENEMY_CLASS, loadConfig } from '../config';
import { circleBlockedStatic, findClearancePath, moveCircle, nearestFreePoint, segmentBlocked, sweepCircleStatic, tileCenter, type Body } from './arena';
import { BOSS_ATTACK_NAMES, BossFight, type BossContext } from './boss';
import { e002StateProgress, updateE002, type E002Context } from './e002';
import type { AttackOutcome, Enemy, EnemyKind } from './enemy';
import { circleOverlapsRect, circlesOverlap, lineCircle, segmentHit, type Rect } from './geometry';
import { describeMap, generateFloorMap, geometryOf, roomResources, validateFloorMap, type Emission, type FloorMap, type RoomPlan, type RoomResources } from './mapgen';
import { angleDiffDeg, angleOf, DEG_TO_RAD, dirFromDeg, dist, normalize, TIME_EPS } from './math';
import type { InteractionCandidate } from './pickups';
import { reachable } from './pickups';
import { Rng } from './rng';
import { buildRoomArena, cabinGeometry, type Port, type RoomGeometry } from './rooms';
import { deriveSeed, fnv1a32 } from './seeds';
import { generateStock, hintIndex, salePrice, servicePrices, type WeaponOffer } from './shop';
import { canonicalJson } from './persistence';
import { Simulation, type Capsule, type DamageSource, type Projectile, type ProjectileTarget } from './simulation';
import { cancelReload as cancelReloadOf, computeDamage, createWeaponInstance, type WeaponInstance } from './weapons';
import { validateEnvelope, type PayloadShape } from './runSchema';

export const CABIN_ROOM_ID = 'CABINE';
const BOSS_ROOM_ID = 'A1';
/** Nomes de ataque/fonte para a tela de morte (propostas; as fichas não nomeiam). */
const E002_ATTACK_NAME = 'Mergulho';
const WIRE_SOURCE: DamageSource = { attackName: 'Fio descoberto', enemyName: 'Fios do saguão' };
const LIVE_STATES: ReadonlySet<FlowState> = new Set(['CABINE', 'ENTRADA', 'EXPLORACAO', 'BOSS', 'SAQUE', 'RETORNO']);
const WORLD_STATES: ReadonlySet<FlowState> = new Set(['CABINE', 'EXPLORACAO', 'BOSS', 'SAQUE']);
/** Estados de B001 em que reforços podem materializar (etapa3.json/boss/reinforcement/materializeDuring). */
const STRUCTURE_TAGS: ReadonlySet<SolidTag> = new Set(['structural_wall', 'column', 'arena_boundary', 'locked_door']);
const HOSTILE_COVER_TAGS: ReadonlySet<SolidTag> = new Set(['structural_wall', 'column', 'arena_boundary', 'locked_door', 'phaseable']);
/** Gravação (spec "Frequência e janela aceita"): tiro/dano marcam sujo; estes pedem gravação imediata. */
const DIRTY_EVENTS: ReadonlySet<string> = new Set(['shotFired', 'damageTaken', 'enemyDamaged', 'bossDamaged']);
const IMMEDIATE_SAVE_EVENTS: ReadonlySet<string> = new Set([
  'playerDied',
  'bossPhaseChanged',
  'crateOpened',
  'capsuleCollected',
  'heartCollected',
  'coinCollected',
  'weaponPickedUp',
  'weaponReplaced',
  'weaponContainerOpened',
  'roomObjectiveCompleted',
  'enemyDied',
  'rewardGranted',
  'floorSettled',
]);
/** Passo angular da varredura do braço de A em busca da primeira estrutura dentro do cone. */
const CONE_RAY_STEP_DEG = 5;

export interface PendingTransition {
  id: string;
  from: FlowState;
  to: FlowState;
  event: string;
  requestedTick: number;
}

export interface Confirmation {
  id: string;
  kind: ConfirmationKind;
  warning: string | null;
}

export interface PendingEmission {
  emission: Emission;
  retryAt: number;
  /** ID de instância reservado na primeira emissão; um aviso inválido reaproveita o mesmo. */
  instanceId: number | null;
}

export interface RoomRuntime {
  plan: RoomPlan;
  geo: RoomGeometry;
  res: RoomResources;
  visited: boolean;
  objectiveComplete: boolean;
  doorsLocked: boolean;
  encounter: {
    phase: RoomEncounterPhase;
    waveIndex: number;
    timerUntil: number;
    queue: PendingEmission[];
    materialized: number;
    killed: number;
  };
  wireEnterTick: number;
  /** Índice da ativação já testada por fio (uma aplicação por ativação). */
  wireTested: number[];
  terminalUsed: boolean;
  containerOpened: boolean;
}

export interface Coin {
  id: number;
  key: string;
  roomId: string;
  x: number;
  y: number;
  value: number;
  ageTicks: number;
  bornTick: number;
  collectableTick: number;
}

export interface RewardRecord {
  rewardId: string;
  weaponRoll: number;
  weaponDefinitionId: WeaponId | null;
  weaponInstanceId: string | null;
  spawned: boolean;
}

export interface ReinforcementEntry {
  kind: EnemyKind;
  emission: PendingEmission;
}

/** Visita da cabine (spec "Cabine e comércio"): estoque, usos e descartes com ID estável. */
export interface CabinVisit {
  visitId: string;
  preparingFloor: number;
  visitIndex: number;
  environmentId: string;
  hintId: string;
  hintText: string;
  hintShown: boolean;
  readOnly: boolean;
  sliceEndMessage: string | null;
  refreshIndex: number;
  stock: WeaponOffer[];
  purchasedOfferIds: string[];
  consumablesRemaining: Record<ServiceKind, number>;
  refreshUsed: boolean;
  discardedWeaponIds: string[];
  nextFloorPlanId: string;
}

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  expectedRevision: number;
  appliedRevision: number;
  requestDigest: string;
  effects: TransactionEffects;
  result: TransactionResult;
}

export interface ScoreState {
  total: number;
  saturated: boolean;
  streak: number;
  lastKillTick: number;
  kills: number;
  bossPoints: number;
  optionalPoints: number;
  settlementPoints: number;
  noDamageBonus: number;
  damagedThisFloor: boolean;
  activations: number;
  activationsWithHit: Set<number>;
  activationsWithHitCount: number;
}

export interface RunState {
  runId: string;
  /** Revisão econômica: +1 por transação aplicada (inclusive recompensa, liquidação e fim da fatia). */
  revision: number;
  ledger: Map<string, LedgerEntry>;
  save: { immediateReason: string | null; dirtySinceTick: number | null; lastSavedTick: number | null };
  rootSeed: number;
  flow: FlowState;
  previousState: FlowState | null;
  floor: number;
  pending: PendingTransition | null;
  transitionSeq: number;
  confirmation: Confirmation | null;
  confirmationSeq: number;
  map: FloorMap | null;
  mapAttemptsTried: number;
  rooms: Map<string, RoomRuntime>;
  activeRoomId: string;
  cabinGeo: RoomGeometry;
  coins: number;
  coinPickups: Coin[];
  nextCoinId: number;
  boss: BossFight | null;
  bossResolved: boolean;
  reinforcementQueue: ReinforcementEntry[];
  reinforcementsIssued: number;
  batchesTriggered: number;
  lootUnlockTick: number | null;
  rewards: Map<string, RewardRecord>;
  settlementId: string | null;
  floorCompleted: boolean;
  optionalBonusGiven: boolean;
  score: ScoreState;
  activeCombatTicks: number;
  death: DeathSummary | null;
  visit: CabinVisit | null;
  visitIndex: number;
  sliceEnd: { message: string; summaryCommitted: boolean } | null;
  stats: { coinsCollected: number; capsulesCollected: number; kills: number };
  rngs: { combat: Rng; heart: Rng; weapon: Rng; bossReward: Rng };
  bossRewardOverrides: number[];
  encountersEnabled: boolean;
}

let runCounter = 0;

function hex8(n: number): string {
  return (n >>> 0).toString(16).padStart(8, '0');
}

export class RunSimulation extends Simulation {
  /** Sem inicializador: o construtor da base chama reset() antes dos campos da subclasse (ES2022). */
  declare protected rs: RunState;
  /** Com false, transições aguardam ackTransition (persistência do WEB, T20). */
  declare autoAckTransitions: boolean;

  constructor(cfg: GameConfig, seed: number = cfg.seed) {
    super(cfg, seed);
    if (this.autoAckTransitions === undefined) this.autoAckTransitions = true;
  }

  get runData(): RunData {
    if (!this.cfg.run) throw new Error('stage 3 sem etapa3.json');
    return this.cfg.run;
  }

  get isRun(): boolean {
    return this.cfg.stage === 3;
  }

  get flow(): FlowState | null {
    return this.isRun ? this.rs.flow : null;
  }

  // ================================================================ ciclo de vida

  override reset(seed: number = this.seed || this.cfg.seed): void {
    super.reset(seed);
    if (!this.isRun) return;
    if (this.autoAckTransitions === undefined) this.autoAckTransitions = true;
    this.waves.setEnabled(false);
    const run = this.runData;
    const contentVersion = run.persistence.contentVersion;
    const rootSeed = seed >>> 0;
    const s = (stream: string): Rng => new Rng(deriveSeed({ contentVersion, rootSeed, floor: 1, stream }));
    const rngs = { combat: s('combat'), heart: s('loot/heart'), weapon: s('loot/weapon'), bossReward: s('loot/boss-reward') };
    // Críticos e fases de zigue-zague usam o stream combat; corações, a substream loot/heart.
    this.rng = rngs.combat;
    this.heartRng = rngs.heart;
    runCounter++;
    this.rs = {
      runId: `run-${hex8(rootSeed)}-${runCounter}`,
      revision: run.persistence.revisionStart,
      ledger: new Map(),
      save: { immediateReason: null, dirtySinceTick: null, lastSavedTick: null },
      rootSeed,
      flow: 'MENU',
      previousState: null,
      floor: 1,
      pending: null,
      transitionSeq: 0,
      confirmation: null,
      confirmationSeq: 0,
      map: null,
      mapAttemptsTried: 0,
      rooms: new Map(),
      activeRoomId: CABIN_ROOM_ID,
      cabinGeo: cabinGeometry(run),
      coins: run.cabin.initialCoins,
      coinPickups: [],
      nextCoinId: 1,
      boss: null,
      bossResolved: false,
      reinforcementQueue: [],
      reinforcementsIssued: 0,
      batchesTriggered: 0,
      lootUnlockTick: null,
      rewards: new Map(),
      settlementId: null,
      floorCompleted: false,
      optionalBonusGiven: false,
      score: {
        total: 0,
        saturated: false,
        streak: 0,
        lastKillTick: -Infinity,
        kills: 0,
        bossPoints: 0,
        optionalPoints: 0,
        settlementPoints: 0,
        noDamageBonus: 0,
        damagedThisFloor: false,
        activations: 0,
        activationsWithHit: new Set(),
        activationsWithHitCount: 0,
      },
      activeCombatTicks: 0,
      death: null,
      visit: null,
      visitIndex: 0,
      sliceEnd: null,
      stats: { coinsCollected: 0, capsulesCollected: 0, kills: 0 },
      rngs,
      bossRewardOverrides: [],
      encountersEnabled: true,
    };
    this.useRoomArena(CABIN_ROOM_ID);
    this.placePlayer(this.rs.cabinGeo.doors[0] ? { x: this.arena.width / 2, y: this.arena.height / 2 } : this.arena.playerSpawn);
    // MENU → CABINE: a nova tentativa é o próprio reinício (commit da nova run fica com o WEB, T20).
    this.request('CABINE', 'new-run-committed');
    this.processPendingTransition();
    this.flushEvents();
  }

  /** Nova tentativa independente: seed informada (QA) ou aleatória local; runId novo. A viva vira 'abandoned' (D-022). */
  newRun(seed?: number): void {
    const s = seed ?? Math.floor(Math.random() * 0x100000000) >>> 0;
    if (this.isRun && this.rs && this.rs.flow !== 'MORTE' && this.rs.flow !== 'FIM_FATIA') {
      this.emit({ type: 'runAbandoned', runId: this.rs.runId, flowState: this.rs.flow, floor: this.rs.floor, score: this.rs.score.total });
      this.flushEvents();
    }
    if (!this.isRun) {
      this.cfg = loadConfig({ stage: 3 });
      this.reconfigure(this.cfg);
    }
    this.reset(s);
  }

  // ================================================================ ganchos da base

  protected override currentRoomId(): string {
    return this.isRun ? this.rs.activeRoomId : '';
  }

  protected override pickupClockRunning(): boolean {
    if (!this.isRun) return super.pickupClockRunning();
    return this.rs.flow === 'EXPLORACAO' || this.rs.flow === 'BOSS';
  }

  protected override collectionAllowed(): boolean {
    if (!this.isRun) return true;
    const r = this.rs;
    if (r.flow === 'SAQUE') return r.lootUnlockTick !== null && this.tick >= r.lootUnlockTick;
    return WORLD_STATES.has(r.flow);
  }

  protected override emit(body: GameEventBody): void {
    super.emit(body);
    if (!this.isRun || !this.rs) return;
    const s = this.rs.score;
    if (body.type === 'shotFired') s.activations++;
    else if (body.type === 'capsuleCollected') this.rs.stats.capsulesCollected++;
    // Tiro e dano marcam sujo (agrupados pelo WEB em até 1 s); os eventos da lista do spec pedem gravação imediata.
    if (DIRTY_EVENTS.has(body.type)) {
      if (this.rs.save.dirtySinceTick === null) this.rs.save.dirtySinceTick = this.tick;
    } else if (IMMEDIATE_SAVE_EVENTS.has(body.type)) {
      this.requestSave(body.type);
    }
  }

  protected override onActivationHit(activationId: number): void {
    if (!this.isRun) return;
    const sc = this.rs.score;
    if (sc.activationsWithHit.has(activationId)) return;
    sc.activationsWithHit.add(activationId);
    sc.activationsWithHitCount++;
  }

  protected override damagePlayer(amount: number, attackId: number, enemyId: number, source?: DamageSource): 'hit' | 'blocked' {
    if (this.isRun && !(this.rs.flow === 'EXPLORACAO' || this.rs.flow === 'BOSS')) return 'blocked';
    const result = source ? super.damagePlayer(amount, attackId, enemyId, source) : super.damagePlayer(amount, attackId, enemyId);
    // Perder vida por fio ou inimigo desqualifica o bônus sem dano; golpe bloqueado não.
    if (this.isRun && result === 'hit' && amount > 0) this.rs.score.damagedThisFloor = true;
    return result;
  }

  protected override killPlayer(): void {
    const wasAlive = this.player.alive;
    super.killPlayer();
    if (!this.isRun || !wasAlive) return;
    const r = this.rs;
    // Morte prevalece: cancela confirmação, transição pendente e vitória do passo.
    if (r.confirmation) this.cancelConfirmation('death');
    if (r.pending && r.pending.to !== 'MORTE') r.pending = null;
    r.reinforcementQueue = [];
    for (const room of r.rooms.values()) room.encounter.queue = [];
    r.death = this.buildDeathSummary();
    this.enterFlow({ id: this.nextTransitionId(), from: r.flow, to: 'MORTE', event: 'player-health-zero', requestedTick: this.tick });
    this.emit({ type: 'runDied', summary: r.death });
  }

  protected override deathEventFields(): { waveIndex: number; kills: number; totalEnemies: number; activeSeconds: number } {
    if (!this.isRun) return super.deathEventFields();
    const room = this.rs.rooms.get(this.rs.activeRoomId);
    return {
      waveIndex: room ? Math.max(0, room.encounter.waveIndex + 1) : 0,
      kills: this.rs.stats.kills,
      totalEnemies: this.runData.population.floor1Budget,
      activeSeconds: this.rs.activeCombatTicks / this.cfg.stepHz,
    };
  }

  protected override enemyBodies(exclude: Enemy | null): Body[] {
    const bodies = super.enemyBodies(exclude);
    const b = this.isRun ? this.rs.boss : null;
    if (b && !b.dead && this.rs.activeRoomId === BOSS_ROOM_ID) bodies.push({ id: b.targetId, x: b.x, y: b.y, r: b.radius });
    return bodies;
  }

  protected override projectileExtraTargets(): ProjectileTarget[] {
    const b = this.isRun ? this.rs.boss : null;
    if (!b || b.dead || this.rs.activeRoomId !== BOSS_ROOM_ID) return [];
    return [{ id: b.targetId, x: b.x, y: b.y, r: b.radius, damageable: () => !b.dead, hit: (base, proj) => this.damageBoss(base, proj) }];
  }

  protected override rewardEnemy(e: Enemy, point: Vec2): void {
    super.rewardEnemy(e, point);
    if (!this.isRun) return;
    const r = this.rs;
    r.stats.kills++;
    if (ENEMY_CLASS[e.kind] === 'fraco') {
      this.addCoin(point.x, point.y, this.runData.loot.weakCoinValue, `enemy-${e.id}`, this.tick);
      this.scoreKill();
    }
    const room = r.rooms.get(e.roomId);
    if (room && e.origin === 'encounter') room.encounter.killed++;
  }

  protected override updateOtherEnemy(e: Enemy): void {
    if (e.kind === 'E002') updateE002(e, this.e002Ctx());
  }

  protected override otherEnemyStateProgress(e: Enemy): number {
    return e.kind === 'E002' && this.cfg.run ? e002StateProgress(e, this.cfg.run.enemyE002) : 0;
  }

  protected override updateSpawnWarning(e: Enemy): void {
    if (!this.isRun || e.origin === 'wave' || e.origin === 'qa') {
      super.updateSpawnWarning(e);
      return;
    }
    e.stateElapsed += this.dt;
    const warn = e.kind === 'E002' ? this.runData.enemyE002.spawnWarningSeconds : this.runData.generation.spawnWarningSeconds;
    if (e.stateElapsed < warn - TIME_EPS) return;
    // Revalida no fim do aviso: distância >= 96 de P07 e livre de corpos; senão volta à fila com o mesmo ID.
    if (!this.spawnPointFree({ x: e.x, y: e.y }, e.radius, e)) {
      e.active = false;
      this.emit({ type: 'enemySpawnRescheduled', enemyId: e.id, spawnPointId: e.spawnPointId ?? '' });
      this.requeueEmission(e);
      return;
    }
    e.state = 'IDLE';
    e.stateElapsed = 0;
    this.materializedTotal++;
    if (e.origin === 'encounter') {
      const room = this.rs.rooms.get(e.roomId);
      if (room) room.encounter.materialized++;
    }
    this.emit({ type: 'enemyMaterialized', enemyId: e.id, x: e.x, y: e.y });
  }

  // ================================================================ passo

  override step(): void {
    if (!this.isRun) {
      super.step();
      return;
    }
    if (this.paused) return;
    this.tick++;
    const r = this.rs;
    const p = this.player;
    if (WORLD_STATES.has(r.flow)) {
      const combat = r.flow === 'EXPLORACAO' || r.flow === 'BOSS';
      if (p.alive) {
        this.updateAimFromInput();
        this.filterRunActions();
        this.processActions();
        if (combat) this.tryFire();
        else this.wasFireHeld = this.input.fire;
      } else {
        this.actions.length = 0;
      }
      // Cabine só pelo balcão (D-022): sem deslocamento.
      if (r.flow !== 'CABINE') this.updatePlayerMovement();
      else p.moving = false;
      if (combat) {
        this.updateProjectiles();
        this.updateEnemies();
        this.updateBoss();
        this.updateWires();
      }
      this.resolveBossOutcome();
      if (p.alive) {
        this.updatePickups();
        this.updateCoins();
        this.updateInteraction();
        this.confirmTimers();
      }
      if (!this.input.interact) this.requiresRelease = false;
      if (p.alive && r.flow === 'EXPLORACAO') this.updateEncounter();
      if (p.alive && r.flow === 'BOSS') this.updateReinforcements();
      this.updateStreak();
      if (r.flow === 'SAQUE' && r.lootUnlockTick === this.tick) this.emit({ type: 'lootUnlocked' });
      if (combat && p.alive) r.activeCombatTicks++;
    } else {
      this.actions.length = 0;
    }
    this.processPendingTransition();
    this.flushEvents();
  }

  /** Controles por estado (etapa3.json/flow/controls): CABINE sem dash; SAQUE sem dash e E só após 1 s. */
  protected filterRunActions(): void {
    const r = this.rs;
    const out: typeof this.actions = [];
    for (const a of this.actions) {
      if (a === 'confirm') {
        this.acceptConfirmation();
        continue;
      }
      if (a === 'cancel') {
        if (r.confirmation) this.cancelConfirmation('cancel');
        continue;
      }
      if (a === 'dash' && (r.flow === 'CABINE' || r.flow === 'SAQUE')) {
        this.emit({ type: 'dashRejected', chargesLeft: this.player.dashCharges });
        continue;
      }
      // Com a confirmação aberta, uma pressão nova de E confirma (a que abriu já foi consumida).
      if (a === 'interact' && r.confirmation) {
        this.acceptConfirmation();
        this.requiresRelease = this.input.interact;
        continue;
      }
      if (a === 'interact' && r.flow === 'SAQUE' && (r.lootUnlockTick === null || this.tick < r.lootUnlockTick)) {
        this.requiresRelease = this.input.interact;
        this.emit({ type: 'interactionRejected', reason: 'loot-locked' });
        continue;
      }
      out.push(a);
    }
    this.actions = out;
  }

  // ================================================================ fluxo e transições

  protected nextTransitionId(): string {
    return `${this.rs.runId}:t${++this.rs.transitionSeq}`;
  }

  /** Pedido externo (QA/UI): mesmo contrato do pedido interno, com os eventos entregues na hora. */
  requestTransition(to: FlowState, event: string): boolean {
    const ok = this.request(to, event);
    this.flushEvents();
    return ok;
  }

  /** Uma única transição pendente; P07 morta só transita para MORTE (já aplicada em killPlayer). */
  protected request(to: FlowState, event: string): boolean {
    if (!this.isRun) return false;
    const r = this.rs;
    if (r.pending) {
      this.emit({ type: 'flowTransitionRejected', to, event, reason: 'pending' });
      return false;
    }
    if (!this.player.alive && to !== 'MORTE') {
      this.emit({ type: 'flowTransitionRejected', to, event, reason: 'dead' });
      return false;
    }
    const allowed = this.runData.flow.transitions.some((t) => t.to === to && t.event === event && (t.from === r.flow || (t.from === 'ANY_LIVE' && LIVE_STATES.has(r.flow))));
    if (!allowed) {
      this.emit({ type: 'flowTransitionRejected', to, event, reason: 'state' });
      return false;
    }
    r.pending = { id: this.nextTransitionId(), from: r.flow, to, event, requestedTick: this.tick };
    this.emit({ type: 'flowTransitionRequested', transitionId: r.pending.id, from: r.flow, to, event });
    return true;
  }

  /** ACK da persistência (WEB). Com autoAck, aplicado no fim do passo do pedido. */
  ackTransition(id: string): boolean {
    if (!this.isRun || !this.rs.pending || this.rs.pending.id !== id) return false;
    const t = this.rs.pending;
    this.rs.pending = null;
    this.enterFlow(t);
    this.flushEvents();
    return true;
  }

  protected processPendingTransition(): void {
    const t = this.rs.pending;
    if (!t || !this.autoAckTransitions) return;
    this.rs.pending = null;
    this.enterFlow(t);
  }

  protected enterFlow(t: PendingTransition): void {
    const r = this.rs;
    const from = r.flow;
    r.previousState = from;
    r.flow = t.to;
    if (from === 'CABINE' && t.to !== 'MORTE') this.clearCabinFloor();
    this.requestSave(`transition:${t.to}`);
    this.emit({ type: 'flowStateChanged', transitionId: t.id, from, to: t.to, event: t.event });
    switch (t.to) {
      case 'CABINE':
        this.enterCabin(from === 'RETORNO' ? 2 : 1);
        break;
      case 'ENTRADA':
        // Mapa já validado na confirmação da porta; persistir a entrada segura é do WEB (ACK).
        this.request('EXPLORACAO', 'validated-map-and-entry-checkpoint-committed');
        break;
      case 'EXPLORACAO':
        if (from === 'ENTRADA') this.enterFirstRoom();
        break;
      case 'BOSS':
        this.enterBossArena();
        break;
      case 'SAQUE':
        this.enterLoot();
        break;
      case 'RETORNO':
        this.settleFloor();
        this.request('CABINE', 'floor-settlement-and-next-visit-committed');
        break;
      case 'FIM_FATIA':
        this.finishSlice();
        break;
      default:
        break;
    }
  }

  // ================================================================ confirmação explícita

  protected openConfirmation(kind: ConfirmationKind, warning: string | null = null): void {
    const r = this.rs;
    if (r.confirmation) this.cancelConfirmation('state');
    r.confirmation = { id: `${r.runId}:c${++r.confirmationSeq}`, kind, warning };
    this.emit({ type: 'confirmationOpened', confirmationId: r.confirmation.id, kind, warning });
  }

  cancelConfirmation(reason: 'cancel' | 'death' | 'state' = 'cancel'): void {
    if (!this.isRun) return;
    const c = this.rs.confirmation;
    if (!c) return;
    this.rs.confirmation = null;
    this.emit({ type: 'confirmationCancelled', confirmationId: c.id, kind: c.kind, reason });
  }

  protected acceptConfirmation(): void {
    const r = this.rs;
    const c = r.confirmation;
    if (!c || !this.player.alive) return;
    if (r.pending) {
      this.emit({ type: 'flowTransitionRejected', to: r.pending.to, event: 'confirm', reason: 'pending' });
      return;
    }
    r.confirmation = null;
    this.emit({ type: 'confirmationAccepted', confirmationId: c.id, kind: c.kind });
    switch (c.kind) {
      case 'enter-arena':
        this.request('BOSS', 'mandatory-objectives-complete-and-arena-entry-confirmed');
        return;
      case 'return':
        this.request('RETORNO', 'after-loot-delay-confirm-return');
        return;
      case 'depart': {
        if ((r.visit?.preparingFloor ?? 1) >= this.runData.sliceEnd.preparingFloor) {
          this.request('FIM_FATIA', 'confirm-departure-floor-2');
          return;
        }
        if (!this.prepareMap()) return;
        this.request('ENTRADA', 'confirm-departure-floor-1');
        return;
      }
    }
  }

  /** Confirmação vinda da UI (fora do passo, inclusive com o jogo pausado pelo diálogo). */
  confirm(): void {
    if (!this.isRun) return;
    this.acceptConfirmation();
    this.processPendingTransition();
    this.flushEvents();
  }

  protected confirmKind(kind: ConfirmationKind): boolean {
    if (!this.isRun || this.rs.confirmation?.kind !== kind) return false;
    this.confirm();
    return true;
  }

  confirmArenaEntry(): boolean {
    return this.confirmKind('enter-arena');
  }

  confirmReturn(): boolean {
    if (!this.isRun || this.rs.flow !== 'SAQUE' || this.rs.lootUnlockTick === null || this.tick < this.rs.lootUnlockTick) return false;
    if (!this.rs.confirmation) this.openReturnConfirmation();
    return this.confirmKind('return');
  }

  /** Cabine só pelo balcão (D-022): a saída abre a confirmação com o resumo; nenhuma porta caminhável. */
  requestDeparture(): boolean {
    if (!this.isRun || this.rs.flow !== 'CABINE' || !this.player.alive || this.rs.pending) return false;
    const v = this.rs.visit;
    this.openConfirmation('depart', v?.readOnly ? (v.sliceEndMessage ?? null) : null);
    this.flushEvents();
    return true;
  }

  confirmDeparture(visitId?: string): boolean {
    if (!this.isRun || this.rs.flow !== 'CABINE') return false;
    if (visitId !== undefined && visitId !== this.rs.visit?.visitId) return false;
    if (this.rs.confirmation?.kind !== 'depart' && !this.requestDeparture()) return false;
    return this.confirmKind('depart');
  }

  cancelPending(): void {
    this.cancelConfirmation('cancel');
    this.flushEvents();
  }

  // ================================================================ cabine

  protected enterCabin(preparingFloor: number): void {
    const r = this.rs;
    const run = this.runData;
    r.activeRoomId = CABIN_ROOM_ID;
    r.boss = null;
    for (const e of this.enemies) e.active = false;
    for (const q of this.projectiles) q.active = false;
    this.useRoomArena(CABIN_ROOM_ID);
    this.placePlayer({ x: this.arena.width / 2, y: this.arena.height / 2 });
    this.cancelInteraction('target-invalid');
    if (preparingFloor >= run.sliceEnd.preparingFloor) r.floor = preparingFloor;
    r.visit = this.createVisit(preparingFloor);
  }

  /**
   * Visita com ID estável runId-preparingFloor-visitIndex. Dica = primeiro valor do stream shop (atualização 0),
   * congelada; vitrine do mesmo stream. Reabrir/restaurar não gera nada de novo: tudo fica no estado salvo.
   */
  protected createVisit(preparingFloor: number): CabinVisit {
    const r = this.rs;
    const run = this.runData;
    const visitIndex = r.visitIndex++;
    const readOnly = preparingFloor >= run.sliceEnd.preparingFloor;
    const visitId = `${r.runId}-${preparingFloor}-${visitIndex}`;
    const hints = run.environment.hints;
    const k = hintIndex(run, r.rootSeed, preparingFloor, visitIndex);
    const c = run.cabin;
    return {
      visitId,
      preparingFloor,
      visitIndex,
      environmentId: run.stage.environmentId,
      hintId: readOnly ? 'fim-da-fatia' : `${run.stage.environmentId}/${k}`,
      hintText: readOnly ? run.sliceEnd.message : (hints[k] ?? ''),
      hintShown: false,
      readOnly,
      sliceEndMessage: readOnly ? run.sliceEnd.message : null,
      refreshIndex: 0,
      stock: generateStock(run, r.rootSeed, preparingFloor, visitIndex, 0, visitId),
      purchasedOfferIds: [],
      consumablesRemaining: { ammo: c.ammoPackages.quantityPerVisit, flask: c.flasks.quantityPerVisit, bandage: c.bandage.usesPerVisit, refresh: c.refresh.usesPerVisit },
      refreshUsed: false,
      discardedWeaponIds: [],
      nextFloorPlanId: `${r.runId}-plan-${preparingFloor}`,
    };
  }

  /** Pista exibida pela UI (D-022: persistida). Só depois dela as compras são aceitas. */
  markHintShown(visitId: string, hintId: string): boolean {
    const v = this.isRun ? this.rs.visit : null;
    if (!v || this.rs.flow !== 'CABINE' || v.visitId !== visitId || v.hintId !== hintId) return false;
    if (!v.hintShown) {
      v.hintShown = true;
      this.emit({ type: 'hintShown', visitId, hintId });
      this.requestSave('hint-shown');
      this.flushEvents();
    }
    return true;
  }

  // ================================================================ transações (spec "Transações")

  protected emptyEffects(): TransactionEffects {
    return { coinsDelta: 0, coinsAfter: this.rs.coins, createdInstanceIds: [], removedInstanceIds: [], discardedInstanceIds: [], equippedSlot: null, charges: 0, flasks: 0, health: 0, offerIds: [] };
  }

  protected txResult(req: { id: string; kind: LedgerKind; expectedRevision: number }, status: 'committed' | 'rejected', reason: TransactionRejectReason | null, effects: TransactionEffects | null, repeated = false, applied: number | null = null): TransactionResult {
    return { txId: req.id, kind: req.kind, status, reason, repeated, expectedRevision: req.expectedRevision, appliedRevision: applied, revision: this.rs.revision, effects };
  }

  /** Aplica a transação (ou devolve o resultado original do mesmo id + corpo). Nunca debita numa recusa. */
  applyTransaction(req: TransactionRequest): TransactionResult {
    const res = this.transact(req, true);
    this.flushEvents();
    return res;
  }

  /** Mesma avaliação sem efeito (UI: linhas indisponíveis e motivo). */
  previewTransaction(req: TransactionRequest): TransactionResult {
    return this.transact(req, false);
  }

  protected transact(req: TransactionRequest, apply: boolean): TransactionResult {
    const kinds: readonly EconomicTxKind[] = ['buy-weapon', 'sell-weapon', 'buy-ammo', 'buy-flask', 'bandage', 'refresh', 'pickup-discard'];
    const reject = (reason: TransactionRejectReason): TransactionResult => {
      const res = this.txResult({ id: String(req?.id ?? ''), kind: (kinds.includes(req?.kind) ? req.kind : 'buy-weapon') as LedgerKind, expectedRevision: Number(req?.expectedRevision ?? -1) }, 'rejected', reason, null);
      if (apply && this.isRun) this.emit({ type: 'transactionRejected', txId: res.txId, kind: res.kind as EconomicTxKind, reason });
      return res;
    };
    const limits = this.isRun ? this.runData.persistence.limits : null;
    if (!this.isRun || !limits) return reject('state');
    if (!req || typeof req !== 'object' || typeof req.id !== 'string' || req.id.length === 0 || req.id.length > limits.identifierLength) return reject('invalid-request');
    if (!kinds.includes(req.kind) || !Number.isInteger(req.expectedRevision) || typeof req.visitId !== 'string') return reject('invalid-request');
    const r = this.rs;
    const digest = fnv1a32(canonicalJson(req)).toString(16).padStart(8, '0');
    const prior = r.ledger.get(req.id);
    if (prior) {
      // Mesma id + mesmo corpo: resultado original, sem novo débito, estoque ou RNG.
      if (prior.requestDigest === digest) return { ...prior.result, repeated: true, revision: r.revision };
      return reject('id-conflict');
    }
    if (r.ledger.size >= limits.transactions) return reject('ledger-full');
    if (r.flow !== 'CABINE' || r.pending || !this.player.alive) return reject('state');
    const v = r.visit;
    if (!v || req.visitId !== v.visitId) return reject('visit-mismatch');
    if (req.expectedRevision !== r.revision) return reject('stale-revision');
    // Prévia do andar 2: compra e venda desativadas (D-022); recolher descarte continua gratuito.
    if (v.readOnly && req.kind !== 'pickup-discard') return reject('preview-readonly');
    const purchase = req.kind !== 'sell-weapon' && req.kind !== 'pickup-discard';
    if (purchase && !v.hintShown) return reject('hint-not-shown');
    const fx = this.emptyEffects();
    const why = this.evaluateTx(req, v, fx, apply);
    if (why) return reject(why);
    if (!apply) return this.txResult(req, 'committed', null, fx);
    fx.coinsAfter = r.coins;
    return this.commitLedger(req.id, req.kind, req.expectedRevision, digest, fx);
  }

  /** Registra no ledger, sobe a revisão e pede gravação imediata. */
  protected commitLedger(id: string, kind: LedgerKind, expectedRevision: number, digest: string, fx: TransactionEffects): TransactionResult {
    const r = this.rs;
    r.revision++;
    const result = this.txResult({ id, kind, expectedRevision }, 'committed', null, fx, false, r.revision);
    r.ledger.set(id, { id, kind, expectedRevision, appliedRevision: r.revision, requestDigest: digest, effects: fx, result });
    this.emit({ type: 'transactionCommitted', txId: id, kind, revision: r.revision, coins: r.coins });
    this.requestSave('economic-commit');
    return result;
  }

  /** Transação do sistema (recompensa, liquidação, fim da fatia): uma por ID, no mesmo ledger. */
  protected systemLedger(id: string, kind: LedgerKind, fx: Partial<TransactionEffects>): void {
    const r = this.rs;
    if (r.ledger.has(id)) return;
    this.commitLedger(id, kind, r.revision, fnv1a32(canonicalJson({ id, kind })).toString(16).padStart(8, '0'), { ...this.emptyEffects(), ...fx, coinsAfter: r.coins });
  }

  protected cabinFloorPoint(): Vec2 {
    return { x: this.arena.width / 2 + 48, y: this.arena.height / 2 + 32 };
  }

  /** Validação e efeitos de cada tipo. Retorna o motivo da recusa ou null; com apply=false nada muda. */
  protected evaluateTx(req: TransactionRequest, v: CabinVisit, fx: TransactionEffects, apply: boolean): TransactionRejectReason | null {
    const r = this.rs;
    const run = this.runData;
    const prices = servicePrices(run, v.preparingFloor);
    const p = this.player;
    const freeSlot = this.slots.findIndex((k) => k === null);
    const validReplace = (slot: number | undefined): boolean => Number.isInteger(slot) && slot !== undefined && slot >= 0 && slot < this.slots.length && this.slots[slot] !== null;
    switch (req.kind) {
      case 'buy-weapon': {
        const offer = v.stock.find((o) => o.offerId === req.offerId);
        if (!offer || offer.purchased || this.usedInstanceIds.has(offer.instanceId)) return 'offer-unavailable';
        if (r.coins < offer.price) return 'insufficient-coins';
        // Com três armas: escolher espaço e confirmar; só então debita. Sem escolha não há débito nem retenção.
        if (freeSlot === -1 && !validReplace(req.replaceSlot)) return req.replaceSlot === undefined ? 'replace-slot-required' : 'invalid-slot';
        fx.coinsDelta = -offer.price;
        fx.offerIds = [offer.offerId];
        fx.createdInstanceIds = [offer.instanceId];
        if (!apply) return null;
        const def = this.cfg.weapons[offer.definitionId];
        const slot = freeSlot !== -1 ? freeSlot : (req.replaceSlot as number);
        if (freeSlot === -1) fx.discardedInstanceIds = [this.discardSlot(slot, v)];
        const w = this.createRecord(offer.instanceId, offer.definitionId, def.magazineCapacity, run.loot.acquisition.purchasedReserve, { kind: 'slot', slotIndex: slot }, undefined, {
          acquisitionOrigin: 'purchased',
          priceActuallyPaid: offer.price,
        });
        if (!w) return 'offer-unavailable';
        r.coins -= offer.price;
        offer.purchased = true;
        v.purchasedOfferIds.push(offer.offerId);
        this.equipInto(slot, w);
        fx.equippedSlot = slot;
        return null;
      }
      case 'sell-weapon': {
        const slot = req.slot;
        if (!validReplace(slot) || this.slots[slot as number]?.instanceId !== req.instanceId) return 'invalid-slot';
        const w = this.slots[slot as number];
        if (!w) return 'invalid-slot';
        const value = salePrice(run, { definitionId: w.def.id, acquisitionOrigin: w.acquisitionOrigin, priceActuallyPaid: w.priceActuallyPaid, paidUpgradeCost: w.paidUpgradeCost }, v.preparingFloor);
        fx.coinsDelta = value;
        fx.removedInstanceIds = [w.instanceId];
        if (!apply) return null;
        this.removeSlot(slot as number);
        // Remoção definitiva: o ID nunca volta (usedInstanceIds conserva).
        this.weaponRecords.delete(w.instanceId);
        r.coins = Math.min(run.loot.moneyMaximum, r.coins + value);
        fx.equippedSlot = this.slots[this.activeSlot] ? this.activeSlot : null;
        return null;
      }
      case 'buy-ammo': {
        if (v.consumablesRemaining.ammo <= 0) return 'no-uses-left';
        const w = this.slots[this.activeSlot];
        if (!w) return 'no-weapon';
        const n = run.cabin.ammoPackages.charges;
        // Entrega atômica de 18 na reserva da ativa, só se couber inteira.
        if (w.def.reserveCapacity - w.reserve < n) return 'reserve-space';
        if (r.coins < prices.ammo) return 'insufficient-coins';
        fx.coinsDelta = -prices.ammo;
        fx.charges = n;
        if (!apply) return null;
        r.coins -= prices.ammo;
        w.reserve += n;
        v.consumablesRemaining.ammo--;
        return null;
      }
      case 'buy-flask': {
        if (v.consumablesRemaining.flask <= 0) return 'no-uses-left';
        if (p.flasks >= this.cfg.player.healing.maxFlasks) return 'flasks-full';
        if (r.coins < prices.flask) return 'insufficient-coins';
        fx.coinsDelta = -prices.flask;
        fx.flasks = run.cabin.flasks.flasksPerPurchase;
        if (!apply) return null;
        r.coins -= prices.flask;
        p.flasks = Math.min(this.cfg.player.healing.maxFlasks, p.flasks + run.cabin.flasks.flasksPerPurchase);
        v.consumablesRemaining.flask--;
        return null;
      }
      case 'bandage': {
        if (v.consumablesRemaining.bandage <= 0) return 'no-uses-left';
        const max = this.cfg.player.maxHealth;
        if (p.health >= max) return 'full-health';
        if (r.coins < prices.bandage) return 'insufficient-coins';
        const healed = Math.min(run.cabin.bandage.health, max - p.health);
        fx.coinsDelta = -prices.bandage;
        fx.health = healed;
        if (!apply) return null;
        r.coins -= prices.bandage;
        p.health += healed;
        v.consumablesRemaining.bandage--;
        return null;
      }
      case 'refresh': {
        if (v.consumablesRemaining.refresh <= 0 || v.refreshUsed) return 'no-uses-left';
        if (r.coins < prices.refresh) return 'insufficient-coins';
        fx.coinsDelta = -prices.refresh;
        if (!apply) return null;
        r.coins -= prices.refresh;
        // Só as armas: novos offerIds/instanceIds pela atualização seguinte; consumíveis e usos não voltam.
        v.refreshIndex++;
        v.refreshUsed = true;
        v.consumablesRemaining.refresh--;
        v.stock = generateStock(run, r.rootSeed, v.preparingFloor, v.visitIndex, v.refreshIndex, v.visitId);
        fx.offerIds = v.stock.map((o) => o.offerId);
        return null;
      }
      case 'pickup-discard': {
        const g = this.groundWeapons.find((k) => k.pickupId === req.pickupId && k.roomId === CABIN_ROOM_ID);
        if (!g) return 'not-found';
        if (freeSlot === -1 && !validReplace(req.replaceSlot)) return req.replaceSlot === undefined ? 'replace-slot-required' : 'invalid-slot';
        const w = this.weaponRecords.get(g.instanceId);
        if (!w) return 'not-found';
        fx.createdInstanceIds = [];
        if (!apply) return null;
        const slot = freeSlot !== -1 ? freeSlot : (req.replaceSlot as number);
        if (freeSlot === -1) fx.discardedInstanceIds = [this.discardSlot(slot, v, { x: g.x, y: g.y })];
        this.groundWeapons = this.groundWeapons.filter((k) => k !== g);
        v.discardedWeaponIds = v.discardedWeaponIds.filter((id) => id !== w.instanceId);
        this.equipInto(slot, w);
        fx.equippedSlot = slot;
        return null;
      }
    }
  }

  /** A arma do espaço vai ao chão da cabine (descarte recolhível até a saída). */
  protected discardSlot(slot: number, v: CabinVisit, at: Vec2 = this.cabinFloorPoint()): string {
    const old = this.slots[slot];
    if (!old) return '';
    cancelReloadOf(old);
    old.location = { kind: 'ground', position: { ...at } };
    this.slots[slot] = null;
    this.groundWeapons.push({ pickupId: `ground-${old.instanceId}`, instanceId: old.instanceId, roomId: CABIN_ROOM_ID, x: at.x, y: at.y });
    v.discardedWeaponIds.push(old.instanceId);
    return old.instanceId;
  }

  /** Entra no espaço e equipa (a anterior ativa perde a recarga em curso). */
  protected equipInto(slot: number, w: WeaponInstance): void {
    const prev = this.slots[this.activeSlot];
    if (prev && prev !== w) cancelReloadOf(prev);
    w.location = { kind: 'slot', slotIndex: slot };
    this.slots[slot] = w;
    this.activeSlot = slot;
  }

  /** Retira o espaço e compacta (ocupados continuam prefixo); a ativa vira o menor espaço ocupado restante. */
  protected removeSlot(slot: number): void {
    const wasActive = slot === this.activeSlot;
    const kept = this.slots.filter((k, i) => k !== null && i !== slot) as WeaponInstance[];
    this.slots = Array.from({ length: this.slots.length }, (_, i) => kept[i] ?? null);
    kept.forEach((k, i) => {
      k.location = { kind: 'slot', slotIndex: i };
    });
    if (wasActive || this.activeSlot >= kept.length) this.activeSlot = 0;
    else if (this.activeSlot > slot) this.activeSlot--;
  }

  /** Saída da cabine: descartes não recolhidos somem (spec: recolher até a saída). */
  protected clearCabinFloor(): void {
    for (const g of this.groundWeapons) if (g.roomId === CABIN_ROOM_ID) this.weaponRecords.delete(g.instanceId);
    this.groundWeapons = this.groundWeapons.filter((g) => g.roomId !== CABIN_ROOM_ID);
    if (this.rs.visit) this.rs.visit.discardedWeaponIds = [];
  }

  // ================================================================ pedidos de gravação

  /** Gravação imediata (spec "Eventos imediatos"); o WEB grava e chama markSaved(). */
  protected requestSave(reason: string): void {
    const sv = this.rs.save;
    if (sv.immediateReason) return;
    sv.immediateReason = reason;
    super.emit({ type: 'saveRequested', reason, tick: this.tick } as never);
  }

  markSaved(): void {
    if (!this.isRun) return;
    this.rs.save = { immediateReason: null, dirtySinceTick: null, lastSavedTick: this.tick };
  }

  protected prepareMap(): boolean {
    const r = this.rs;
    const result = generateFloorMap(this.cfg, r.rootSeed, { floor: 1 });
    if (!result.ok) {
      this.emit({ type: 'mapGenerationFailed', error: result.error });
      this.emit({ type: 'flowTransitionRejected', to: 'ENTRADA', event: 'confirm-departure-floor-1', reason: 'map-error' });
      return false;
    }
    this.installMap(result.map, result.attemptsTried);
    return true;
  }

  protected installMap(map: FloorMap, attemptsTried: number): void {
    const r = this.rs;
    r.map = map;
    r.mapAttemptsTried = attemptsTried;
    r.rooms = new Map();
    for (const plan of map.rooms) {
      const geo = geometryOf(this.cfg, plan);
      const res = roomResources(this.cfg, plan);
      r.rooms.set(plan.roomId, {
        plan,
        geo,
        res,
        visited: false,
        objectiveComplete: false,
        doorsLocked: false,
        encounter: { phase: plan.waves.length > 0 ? 'idle' : 'none', waveIndex: -1, timerUntil: 0, queue: [], materialized: 0, killed: 0 },
        wireEnterTick: 0,
        wireTested: geo.wires.map(() => -1),
        terminalUsed: false,
        containerOpened: false,
      });
      // Caixas de rota (6) e de boss (12); a de limiar nasce travada.
      for (const c of res.crates) {
        const supply = this.runData.boss.supplies.find((s) => s.id === c.id);
        this.crates.push(this.makeCrate(c.id, plan.roomId, c.position.x, c.position.y, { capsules: c.capsules, radii: c.radii, angles: c.angles, unlocked: !supply || supply.unlockHealthFraction >= 1 }));
      }
    }
    this.emit({ type: 'mapGenerated', mapId: map.id, attempt: map.attempt, fallback: map.fallback, attemptsTried });
  }

  // ================================================================ salas e portas

  protected roomGeo(roomId: string): RoomGeometry {
    if (roomId === CABIN_ROOM_ID) return this.rs.cabinGeo;
    const room = this.rs.rooms.get(roomId);
    if (!room) throw new Error(`sala desconhecida ${roomId}`);
    return room.geo;
  }

  /** Reconstrói os colisores da sala ativa (portas trancadas e coberturas temporárias de B). */
  protected useRoomArena(roomId: string): void {
    const geo = this.roomGeo(roomId);
    const room = this.rs.rooms.get(roomId);
    const locked: Port[] = [];
    if (room) for (const d of geo.doors) if (this.doorLocked(room, d.port)) locked.push(d.port);
    const boss = roomId === BOSS_ROOM_ID ? this.rs.boss : null;
    const extra = boss ? boss.falseDoors.map((f) => ({ id: f.id, tag: 'false_door' as SolidTag, rect: f.rect })) : [];
    this.arena = buildRoomArena(this.cfg, geo, { lockedPorts: locked, extra });
  }

  protected placePlayer(p: Vec2): void {
    const pl = this.player;
    pl.x = p.x;
    pl.y = p.y;
    pl.dashActive = false;
  }

  protected edgeFrom(roomId: string, port: Port): { to: string; toPort: Port } | null {
    const e = this.rs.map?.edges.find((k) => k.from === roomId && k.port === port);
    return e ? { to: e.to, toPort: e.toPort } : null;
  }

  protected mandatoryComplete(): boolean {
    for (const room of this.rs.rooms.values()) {
      if ((room.plan.role === 'entry' || room.plan.role === 'mandatory') && !room.objectiveComplete) return false;
    }
    return this.rs.rooms.size > 0;
  }

  /** Porta trancada: sala em combate, arena indisponível ou retorno travado durante BOSS. */
  protected doorLocked(room: RoomRuntime, port: Port): boolean {
    if (room.doorsLocked) return true;
    const edge = this.edgeFrom(room.plan.roomId, port);
    if (!edge) return true;
    if (edge.to === BOSS_ROOM_ID) return !this.mandatoryComplete();
    if (room.plan.roomId === BOSS_ROOM_ID) return true;
    return false;
  }

  protected doorKind(roomId: string, port: Port): DoorView['kind'] {
    if (roomId === CABIN_ROOM_ID) return 'exit';
    const edge = this.edgeFrom(roomId, port);
    return edge?.to === BOSS_ROOM_ID ? 'arena' : 'normal';
  }

  protected enterFirstRoom(): void {
    const r = this.rs;
    const first = r.map?.rooms[0];
    if (!first) return;
    this.enterRoom(first.roomId, null, roomResources(this.cfg, first).playerEntry ?? this.roomGeo(first.roomId).doors[0]?.arrival ?? { x: 80, y: 176 });
  }

  /** Troca de sala: tiros aliados restantes somem sem reembolso; entidades resolvidas conservam IDs. */
  protected enterRoom(roomId: string, fromPort: Port | null, arrival: Vec2): void {
    const r = this.rs;
    const from = r.activeRoomId;
    for (const q of this.projectiles) q.active = false;
    this.cancelInteraction('target-invalid');
    r.activeRoomId = roomId;
    const room = r.rooms.get(roomId);
    if (room) {
      room.visited = true;
      room.wireEnterTick = this.tick;
      room.wireTested = room.geo.wires.map(() => -1);
      // Sala não resolvida: tranca saídas, espera 1 s e só então os avisos de 0,9 s.
      if (room.encounter.phase === 'idle' && r.encountersEnabled) {
        room.doorsLocked = true;
        room.encounter.phase = 'entry-delay';
        room.encounter.timerUntil = this.tick + this.ticksOf(this.runData.generation.roomEntryDelaySeconds);
        this.emit({ type: 'roomDoorsLocked', roomId });
      }
    }
    this.useRoomArena(roomId);
    this.placePlayer(arrival);
    this.emit({ type: 'roomEntered', roomId, fromRoomId: from === roomId ? null : from, port: fromPort });
  }

  protected override extraInteractionCandidates(): InteractionCandidate[] {
    if (!this.isRun) return [];
    const r = this.rs;
    const p = this.player;
    const radius = this.cfg.survival.interaction.radius;
    const tags = this.cfg.combat.pickupBlockTags;
    const out: InteractionCandidate[] = [];
    const push = (kind: InteractionCandidate['kind'], id: string, at: Vec2): void => {
      const d = reachable(this.arena, p, at, radius, tags);
      if (d !== null) out.push({ kind, id, pickupId: null, x: at.x, y: at.y, distance: d });
    };
    const roomId = r.activeRoomId;
    const geo = this.roomGeo(roomId);
    if (r.flow === 'CABINE') return out;
    const room = r.rooms.get(roomId);
    if (!room) return out;
    if (r.flow === 'SAQUE' && roomId === BOSS_ROOM_ID) {
      for (const d of geo.doors) push('return', `${roomId}:return`, d.anchor);
      return out;
    }
    if (r.flow !== 'EXPLORACAO') return out;
    for (const d of geo.doors) push('door', `${roomId}:${d.port}`, d.anchor);
    if (room.res.terminal && !room.terminalUsed) push('terminal', `${roomId}:terminal`, room.res.terminal);
    if (room.res.container && !room.containerOpened) push('container', room.res.container.id, room.res.container.position);
    return out;
  }

  protected override pressSpecial(target: InteractionCandidate): void {
    if (!this.isRun) return;
    const r = this.rs;
    switch (target.kind) {
      case 'door':
        this.pressDoor(target.id);
        return;
      case 'return':
        this.openReturnConfirmation();
        return;
      case 'terminal':
        this.pressTerminal();
        return;
      case 'container':
        this.openContainer(target.id);
        return;
      default:
        return;
    }
  }

  /** O que fica no chão da sala ao retornar (descartado na liquidação). */
  leftBehind(): { capsules: number; coins: number; weapons: Array<{ name: string; rarity: string }> } {
    const r = this.rs;
    const room = r.activeRoomId;
    const weapons: Array<{ name: string; rarity: string }> = [];
    for (const g of this.groundWeapons) {
      const w = g.roomId === room ? this.weaponRecords.get(g.instanceId) : undefined;
      if (w) weapons.push({ name: w.def.name, rarity: w.rarity });
    }
    return {
      capsules: this.capsules.filter((c) => c.roomId === room).length,
      coins: r.coinPickups.filter((c) => c.roomId === room).reduce((n, c) => n + c.value, 0),
      weapons,
    };
  }

  protected openReturnConfirmation(): void {
    const left = this.leftBehind();
    const n = left.capsules + left.weapons.length + (left.coins > 0 ? 1 : 0);
    this.openConfirmation('return', n > 0 ? `${left.capsules} cápsulas · ${left.coins} moedas · ${left.weapons.length} armas ficarão no chão` : null);
  }

  protected pressDoor(doorId: string): void {
    const r = this.rs;
    const [roomId, portRaw] = doorId.split(':');
    const port = portRaw as Port;
    if (roomId === CABIN_ROOM_ID) {
      const v = r.visit;
      this.openConfirmation('depart', v?.readOnly ? (v.sliceEndMessage ?? null) : null);
      return;
    }
    const room = r.rooms.get(roomId ?? '');
    const edge = this.edgeFrom(roomId ?? '', port);
    if (!room || !edge) return;
    if (room.doorsLocked) {
      this.emit({ type: 'doorRejected', doorId, reason: 'combat' });
      this.emit({ type: 'interactionRejected', reason: 'locked' });
      return;
    }
    if (edge.to === BOSS_ROOM_ID) {
      if (!this.mandatoryComplete()) {
        this.emit({ type: 'doorRejected', doorId, reason: 'arena-unavailable' });
        this.emit({ type: 'interactionRejected', reason: 'objective-pending' });
        return;
      }
      this.openConfirmation('enter-arena');
      return;
    }
    if (this.doorLocked(room, port)) {
      this.emit({ type: 'doorRejected', doorId, reason: 'locked' });
      this.emit({ type: 'interactionRejected', reason: 'locked' });
      return;
    }
    // R0: alcançar a saída segura conclui o objetivo.
    if (room.plan.objective === 'reach-exit' && !room.objectiveComplete) this.completeObjective(room);
    const target = r.rooms.get(edge.to);
    if (!target) return;
    const arrival = target.geo.doors.find((d) => d.port === edge.toPort)?.arrival ?? target.geo.doors[0]?.arrival;
    if (!arrival) return;
    this.enterRoom(edge.to, edge.toPort, arrival);
  }

  protected completeObjective(room: RoomRuntime): void {
    if (room.objectiveComplete) return;
    room.objectiveComplete = true;
    this.emit({ type: 'roomObjectiveCompleted', roomId: room.plan.roomId, objective: room.plan.objective });
    if (room.plan.role === 'optional' && !this.rs.optionalBonusGiven) {
      this.rs.optionalBonusGiven = true;
      const pts = this.runData.score.optionalPerFloor * this.rs.floor;
      this.rs.score.optionalPoints += pts;
      this.addScore(pts, 'optional');
    }
    // Arena revelada: a porta R2→A1 deixa de estar trancada.
    if (this.rs.activeRoomId === room.plan.roomId) this.useRoomArena(room.plan.roomId);
  }

  protected pressTerminal(): void {
    const room = this.rs.rooms.get(this.rs.activeRoomId);
    if (!room) return;
    if (room.terminalUsed) {
      this.emit({ type: 'terminalRejected', reason: 'used' });
      return;
    }
    if (room.encounter.phase !== 'cleared' && room.encounter.phase !== 'none') {
      this.emit({ type: 'terminalRejected', reason: 'waves-pending' });
      this.emit({ type: 'interactionRejected', reason: 'objective-pending' });
      return;
    }
    room.terminalUsed = true;
    this.emit({ type: 'terminalActivated', roomId: room.plan.roomId });
    this.completeObjective(room);
  }

  /** Recipiente garantido: cria a arma física encontrada (cheia, reserva floor(25%)), sem recolher na mesma pressão. */
  protected openContainer(id: string): void {
    const r = this.rs;
    const room = r.rooms.get(r.activeRoomId);
    const c = room?.res.container;
    if (!room || !c || c.id !== id) return;
    if (room.containerOpened) {
      this.emit({ type: 'weaponContainerRejected', containerId: id, reason: 'opened' });
      return;
    }
    if (!room.objectiveComplete) {
      this.emit({ type: 'weaponContainerRejected', containerId: id, reason: 'locked' });
      this.emit({ type: 'interactionRejected', reason: 'objective-pending' });
      return;
    }
    const def = this.pickFloorWeapon(r.rngs.weapon.next());
    const point = nearestFreePoint(this.arena, c.position.x, c.position.y, 0, this.cfg.combat.pickupBlockTags) ?? c.position;
    const instanceId = `${r.runId}-found-f${r.floor}-${c.id}`;
    const w = this.createFoundWeapon(instanceId, def, point);
    if (!w) return;
    room.containerOpened = true;
    this.emit({ type: 'weaponContainerOpened', containerId: id, instanceId, definitionId: def, position: { ...point } });
  }

  /** Arma comum permitida ao andar (introdução <= andar), escolhida uniformemente pelo valor u ∈ [0,1). */
  protected pickFloorWeapon(u: number): WeaponId {
    const intro = this.runData.cabin.weaponIntroductions as Record<WeaponId, number>;
    const allowed = (Object.keys(intro) as WeaponId[]).filter((id) => (intro[id] ?? Infinity) <= this.rs.floor).sort();
    return allowed[Math.min(allowed.length - 1, Math.floor(u * allowed.length))] ?? 'W001';
  }

  protected createFoundWeapon(instanceId: string, def: WeaponId, point: Vec2): boolean {
    const d = this.cfg.weapons[def];
    const reserve = Math.floor(this.runData.loot.acquisition.foundReserveFraction * d.reserveCapacity);
    const w = this.createRecord(instanceId, def, d.magazineCapacity, reserve, { kind: 'ground', position: { ...point } });
    if (!w) return false;
    this.groundWeapons.push({ pickupId: `ground-${instanceId}`, instanceId, roomId: this.rs.activeRoomId, x: point.x, y: point.y });
    return true;
  }

  // ================================================================ encontros finitos

  protected updateEncounter(): void {
    const r = this.rs;
    const room = r.rooms.get(r.activeRoomId);
    if (!room || !r.encountersEnabled) return;
    const enc = room.encounter;
    const gen = this.runData.generation;
    switch (enc.phase) {
      case 'entry-delay':
        if (this.tick >= enc.timerUntil) this.startWave(room, 0);
        return;
      case 'between-waves':
        if (this.tick >= enc.timerUntil) this.startWave(room, enc.waveIndex + 1);
        return;
      case 'active': {
        this.processQueue(room);
        const threats = this.enemies.filter((e) => e.active && e.origin === 'encounter' && e.roomId === room.plan.roomId).length;
        if (enc.queue.length > 0 || threats > 0) return;
        this.emit({ type: 'roomWaveCleared', roomId: room.plan.roomId, waveIndex: enc.waveIndex + 1 });
        if (enc.waveIndex + 1 < room.plan.waves.length) {
          enc.phase = 'between-waves';
          enc.timerUntil = this.tick + this.ticksOf(this.runData.population.waveDelaySeconds);
          return;
        }
        enc.phase = 'cleared';
        room.doorsLocked = false;
        this.emit({ type: 'roomDoorsUnlocked', roomId: room.plan.roomId });
        // Ondas finitas concluem R1/O1; R2 ainda pede o terminal de energia.
        if (room.plan.objective === 'finite-waves') this.completeObjective(room);
        this.useRoomArena(room.plan.roomId);
        void gen;
        return;
      }
      default:
        return;
    }
  }

  protected startWave(room: RoomRuntime, index: number): void {
    const wave = room.plan.waves[index];
    const enc = room.encounter;
    if (!wave) {
      enc.phase = 'cleared';
      return;
    }
    enc.waveIndex = index;
    enc.phase = 'active';
    enc.queue = wave.emissions.map((emission) => ({ emission, retryAt: this.tick, instanceId: null }));
    this.emit({ type: 'roomWaveStarted', roomId: room.plan.roomId, waveIndex: index + 1, emissions: wave.emissions.length });
    this.processQueue(room);
  }

  /** Ponto livre para nascer: corpo/parede/fio livres e P07 a >= 96 (inclusive). */
  protected spawnPointFree(p: Vec2, radius: number, self: Enemy | null): boolean {
    const tags = this.cfg.combat.movementSolidTags;
    if (circleBlockedStatic(this.arena, p.x, p.y, radius, tags)) return false;
    const geo = this.roomGeo(this.rs.activeRoomId);
    if (geo.wires.some((w) => circleOverlapsRect(p.x, p.y, radius, w))) return false;
    const pl = this.player;
    if (pl.alive && dist(p.x, p.y, pl.x, pl.y) < this.runData.generation.spawnMinimumPlayerDistance) return false;
    const minE = this.cfg.arena.waves.minimumEnemySpawnDistance;
    for (const e of this.enemies) {
      if (!e.active || e === self || e.state === 'DEAD') continue;
      if (dist(p.x, p.y, e.x, e.y) < Math.max(minE, radius + e.radius)) return false;
    }
    const b = this.rs.boss;
    if (b && !b.dead && this.rs.activeRoomId === BOSS_ROOM_ID && circlesOverlap(p.x, p.y, radius, b.x, b.y, b.radius)) return false;
    return true;
  }

  protected enemyRadius(kind: EnemyKind): number {
    return kind === 'E002' ? this.runData.enemyE002.colliderRadius : this.cfg.enemy.radius;
  }

  /** Emissões em ordem; pocket inicial do stream population e depois circular; reserva antes da próxima. */
  protected processQueue(room: RoomRuntime): void {
    const enc = room.encounter;
    const pop = this.runData.population;
    const pockets = room.geo.pockets;
    const remaining: PendingEmission[] = [];
    for (const pe of enc.queue) {
      const live = this.enemies.filter((e) => e.active && e.origin !== 'qa');
      const sameType = live.filter((e) => e.kind === pe.emission.enemy).length;
      if (pe.retryAt > this.tick || live.length >= pop.floor1SimultaneousCap || sameType >= pop.sameTypeCap) {
        remaining.push(pe);
        continue;
      }
      const r = this.enemyRadius(pe.emission.enemy);
      let chosen = -1;
      for (let i = 0; i < pockets.length; i++) {
        const k = (pe.emission.pocketStart + i) % pockets.length;
        const pt = pockets[k];
        if (pt && this.spawnPointFree(pt, r, null)) {
          chosen = k;
          break;
        }
      }
      const point = chosen >= 0 ? pockets[chosen] : undefined;
      if (!point || !this.createEncounterWarning(pe, point, `p${chosen}`, 'encounter', room.plan.roomId)) {
        pe.retryAt = this.tick + this.ticksOf(this.runData.generation.blockedSpawnRetrySeconds);
        remaining.push(pe);
      }
    }
    enc.queue = remaining;
  }

  protected createEncounterWarning(pe: PendingEmission, point: Vec2, pointId: string, origin: 'encounter' | 'boss', roomId: string): boolean {
    const e = this.allocEnemy();
    if (!e) return false;
    this.initEnemy(e, point.x, point.y, 'SPAWN_WARNING', pointId, false);
    if (pe.instanceId !== null) {
      // Mesma emissão reagendada: mesmo ID de instância (não é respawn nem nova recompensa).
      this.nextEnemyId--;
      e.id = pe.instanceId;
    } else {
      pe.instanceId = e.id;
    }
    this.configureKind(e, pe.emission.enemy);
    e.origin = origin;
    e.emissionId = pe.emission.id;
    e.roomId = roomId;
    this.emit({ type: 'enemySpawnWarning', enemyId: e.id, x: point.x, y: point.y, spawnPointId: pointId });
    return true;
  }

  protected configureKind(e: Enemy, kind: EnemyKind): void {
    e.kind = kind;
    if (kind === 'E002') {
      const d = this.runData.enemyE002;
      e.radius = d.colliderRadius;
      e.armor = d.armor;
      e.health = d.health;
      e.maxHealth = d.health;
    }
  }

  protected requeueEmission(e: Enemy): void {
    const emission: PendingEmission = {
      emission: { id: e.emissionId ?? '', enemy: e.kind, pocketStart: 0 },
      retryAt: this.tick + this.ticksOf(this.runData.generation.blockedSpawnRetrySeconds),
      instanceId: e.id,
    };
    if (e.origin === 'boss') {
      this.rs.reinforcementQueue.unshift({ kind: e.kind, emission });
      return;
    }
    const room = this.rs.rooms.get(e.roomId);
    if (!room) return;
    const plan = room.plan.waves.flatMap((w) => w.emissions).find((k) => k.id === e.emissionId);
    if (plan) emission.emission = plan;
    room.encounter.queue.unshift(emission);
  }

  // ================================================================ fios de AM01

  protected wireCycleTicks(): { warn: number; active: number; rest: number; cycle: number } {
    const w = this.runData.environment.wires;
    const warn = this.ticksOf(w.warningSeconds);
    const active = this.ticksOf(w.activeSeconds);
    const rest = this.ticksOf(w.restSeconds);
    return { warn, active, rest, cycle: warn + active + rest };
  }

  /** Fase do fio: o primeiro estado ao entrar é aviso; ciclo aviso → ativo → repouso sem deslocar geometria. */
  protected wirePhase(room: RoomRuntime): { phase: 'warning' | 'active' | 'rest'; activation: number; progress: number } {
    const c = this.wireCycleTicks();
    const t = Math.max(0, this.tick - room.wireEnterTick);
    const k = t % c.cycle;
    const activation = Math.floor(t / c.cycle);
    if (k < c.warn) return { phase: 'warning', activation, progress: k / c.warn };
    if (k < c.warn + c.active) return { phase: 'active', activation, progress: (k - c.warn) / c.active };
    return { phase: 'rest', activation, progress: (k - c.warn - c.active) / c.rest };
  }

  protected updateWires(): void {
    const r = this.rs;
    const room = r.rooms.get(r.activeRoomId);
    const p = this.player;
    if (!room || !p.alive || room.geo.wires.length === 0) return;
    const ph = this.wirePhase(room);
    if (ph.phase !== 'active') return;
    const dmg = this.runData.environment.wires.damage;
    room.geo.wires.forEach((rect, i) => {
      if (!p.alive || room.wireTested[i] === ph.activation) return;
      if (!circleOverlapsRect(p.x, p.y, p.r, rect)) return;
      // Uma aplicação por ativação (bloqueada pela proteção também consome o teste).
      room.wireTested[i] = ph.activation;
      this.damagePlayer(dmg, this.nextAttackId++, -2000 - i, WIRE_SOURCE);
    });
  }

  // ================================================================ E002

  protected e002Ctx(): E002Context {
    const run = this.runData;
    const p = this.player;
    return {
      time: this.time,
      dt: this.dt,
      cfg: run.enemyE002,
      player: { x: p.x, y: p.y, r: p.r, alive: p.alive },
      canSee: (e) => !segmentBlocked(this.arena, e.x, e.y, p.x, p.y, this.cfg.combat.sightBlockTags),
      waypoint: (e, target) => this.waypoint(e, target),
      move: (e, dx, dy) => {
        const bodies = this.enemyBodies(e);
        if (p.alive) bodies.push({ id: -1, x: p.x, y: p.y, r: p.r });
        const next = moveCircle(this.arena, e, dx, dy, e.radius, this.cfg.combat.movementSolidTags, bodies, e.id, this.cfg.combat.clearanceEpsilon);
        e.x = next.x;
        e.y = next.y;
      },
      resolveDiveReach: (e, origin, dir, distance) => {
        const tags = new Set(run.enemyE002.diveBlockedBy as SolidTag[]);
        const hit = sweepCircleStatic(this.arena, origin.x, origin.y, dir.x * distance, dir.y * distance, e.radius, tags);
        const len = hit ? Math.max(0, hit.t * distance - this.cfg.combat.clearanceEpsilon) : distance;
        return { x: origin.x + dir.x * len, y: origin.y + dir.y * len };
      },
      resolveLanding: (e, origin, reach) => {
        // Pouso não sobrepõe outro corpo (nem P07): recua ao longo da linha até um ponto livre.
        const bodies = this.enemyBodies(e);
        bodies.push({ id: -1, x: p.x, y: p.y, r: p.r });
        const total = dist(origin.x, origin.y, reach.x, reach.y);
        const dir = normalize(reach.x - origin.x, reach.y - origin.y);
        for (let len = total; len > 0; len = Math.max(0, len - 2)) {
          const end = { x: origin.x + dir.x * len, y: origin.y + dir.y * len };
          if (!bodies.some((b) => circlesOverlap(end.x, end.y, e.radius, b.x, b.y, b.r))) return end;
          if (len === 0) break;
        }
        return { ...origin };
      },
      diveHit: (e, a, b) => {
        if (!p.alive) return 'miss';
        const h = segmentHit(lineCircle(a.x, a.y, b.x - a.x, b.y - a.y, p.x, p.y, e.radius + p.r));
        const inside = circlesOverlap(b.x, b.y, e.radius, p.x, p.y, p.r);
        if (!h && !inside) return 'miss';
        this.emit({ type: 'enemyAttack', enemyId: e.id, attackId: e.attackId });
        return this.damagePlayer(run.enemyE002.damage, e.attackId, e.id, { attackName: E002_ATTACK_NAME, enemyName: run.enemyE002.name });
      },
      landingFree: (e, pt) => {
        const bodies = this.enemyBodies(e);
        if (p.alive) bodies.push({ id: -1, x: p.x, y: p.y, r: p.r });
        return !bodies.some((b) => circlesOverlap(pt.x, pt.y, e.radius, b.x, b.y, b.r));
      },
      nextAttackId: () => this.nextAttackId++,
      onTelegraph: (e) => this.emit({ type: 'enemyTelegraph', enemyId: e.id, x: e.diveReach.x, y: e.diveReach.y, radius: e.radius }),
    };
  }

  // ================================================================ B001

  protected enterBossArena(): void {
    const r = this.rs;
    const room = r.rooms.get(BOSS_ROOM_ID);
    if (!room) return;
    const start = room.res.bossStart ?? { x: 336, y: 176 };
    r.boss = new BossFight(this.runData.boss, start, this.tick, `${r.runId}-B001`, {
      introSeconds: this.runData.generation.spawnWarningSeconds,
      tileSize: this.runData.generation.tileSize,
    });
    r.bossResolved = false;
    room.doorsLocked = true;
    this.enterRoom(BOSS_ROOM_ID, 'W', room.res.playerEntry ?? room.geo.doors[0]?.arrival ?? { x: 80, y: 176 });
    this.emit({ type: 'bossSpawned', instanceId: r.boss.instanceId, x: start.x, y: start.y, health: r.boss.health });
  }

  protected bossCtx(boss: BossFight): BossContext {
    const p = this.player;
    return {
      tick: this.tick,
      dt: this.dt,
      stepHz: this.cfg.stepHz,
      cfg: this.runData.boss,
      player: { x: p.x, y: p.y, r: p.r, alive: p.alive },
      waypoint: (target) => {
        const tags = this.cfg.combat.movementSolidTags;
        const clear = (to: Vec2) => sweepCircleStatic(this.arena, boss.x, boss.y, to.x - boss.x, to.y - boss.y, boss.radius, tags) === null;
        if (clear(target)) return target;
        // Caminho que respeita o raio do corpo: o vão de 32 entre colunas não comporta r24.
        const path = findClearancePath(this.arena, boss, target, boss.radius, tags);
        for (let i = path.length - 1; i >= 0; i--) {
          const s = path[i];
          if (!s) continue;
          const c = tileCenter(this.arena, s.tx, s.ty);
          if (clear(c)) return c;
        }
        const first = path[0];
        return first ? tileCenter(this.arena, first.tx, first.ty) : target;
      },
      move: (dx, dy) => {
        const bodies = this.enemyBodies(null).filter((b) => b.id !== boss.targetId);
        if (p.alive) bodies.push({ id: -1, x: p.x, y: p.y, r: p.r });
        const next = moveCircle(this.arena, boss, dx, dy, boss.radius, this.cfg.combat.movementSolidTags, bodies, boss.targetId, this.cfg.combat.clearanceEpsilon);
        boss.x = next.x;
        boss.y = next.y;
      },
      coneStructureHit: (origin, dir, radius, degrees) => {
        const base = angleOf(dir.x, dir.y);
        let best: { t: number; p: Vec2 } | null = null;
        for (let off = -degrees / 2; off <= degrees / 2 + 1e-9; off += CONE_RAY_STEP_DEG) {
          const d = dirFromDeg(base + off);
          const hit = sweepCircleStatic(this.arena, origin.x, origin.y, d.x * radius, d.y * radius, 0, STRUCTURE_TAGS);
          if (hit && (!best || hit.t < best.t)) best = { t: hit.t, p: { x: origin.x + d.x * radius * hit.t, y: origin.y + d.y * radius * hit.t } };
        }
        return best ? best.p : null;
      },
      coneHitsPlayer: (origin, dir, radius, degrees) => this.circleInCone(origin, dir, radius, degrees),
      damagePlayer: (amount, attackId, attackName) => this.damagePlayer(amount, attackId, boss.targetId, { attackName, enemyName: this.runData.boss.name }),
      segmentFree: (a, b) => !segmentBlocked(this.arena, a.x, a.y, b.x, b.y, STRUCTURE_TAGS),
      sweepKey: (from, d, radius) => {
        const blocker = sweepCircleStatic(this.arena, from.x, from.y, d.x, d.y, radius, STRUCTURE_TAGS);
        const ph = p.alive ? segmentHit(lineCircle(from.x, from.y, d.x, d.y, p.x, p.y, radius + p.r)) : null;
        return { blocker: blocker ? blocker.t : null, player: ph ? ph.t : null };
      },
      nextAttackId: () => this.nextAttackId++,
      nextProjectileId: () => this.nextProjectileId++,
      onStateChanged: (from: BossStateName, to: BossStateName) => this.emit({ type: 'bossStateChanged', from, to, phase: boss.phase, attackId: boss.attackId }),
      onPhaseChanged: (phase) => this.emit({ type: 'bossPhaseChanged', phase }),
      onAttackFailed: (attackId) => this.emit({ type: 'bossAttackFailed', attackId, reason: 'key-blocked' }),
    };
  }

  /** Círculo de P07 dentro do setor (raio + r, meia-abertura + asin(r/d)) e sem cobertura até a origem. */
  protected circleInCone(origin: Vec2, dir: Vec2, radius: number, degrees: number): boolean {
    const p = this.player;
    if (!p.alive) return false;
    const d = dist(origin.x, origin.y, p.x, p.y);
    if (d > radius + p.r) return false;
    if (d > 1e-9) {
      const off = Math.abs(angleDiffDeg(angleOf(p.x - origin.x, p.y - origin.y), angleOf(dir.x, dir.y)));
      const allow = degrees / 2 + Math.asin(Math.min(1, p.r / d)) / DEG_TO_RAD;
      if (off > allow) return false;
    }
    return !segmentBlocked(this.arena, origin.x, origin.y, p.x, p.y, HOSTILE_COVER_TAGS);
  }

  protected updateBoss(): void {
    const r = this.rs;
    const b = r.boss;
    if (!b || r.flow !== 'BOSS' || b.dead) return;
    b.update(this.bossCtx(b));
    if (b.coverChanged) this.useRoomArena(BOSS_ROOM_ID);
  }

  /** Dano aliado em B001: armadura do estado (10 / 0 nas janelas), vulnerabilidade 1, crítico da arma. */
  protected damageBoss(base: number, proj: Projectile): void {
    const r = this.rs;
    const b = r.boss;
    if (!b || b.dead) return;
    const c = this.cfg.combat;
    const armor = b.armor;
    const amount = computeDamage(base, {
      instancePower: c.instancePower,
      elementMultiplier: c.physicalVsPhysicalMultiplier,
      armor,
      phaseVulnerability: this.runData.boss.vulnerabilityMultiplier,
      criticalMultiplier: proj.critical ? c.criticalMultiplier : null,
    });
    const before = b.health;
    const wasPending = b.pendingPhase;
    b.applyDamage(amount, this.tick);
    this.emit({ type: 'bossDamaged', amount, health: Math.max(0, b.health), armor, projectileId: proj.id, activationId: proj.activationId, critical: proj.critical });
    if (b.pendingPhase && !wasPending) this.emit({ type: 'bossStateChanged', from: b.state, to: b.state, phase: b.phase, attackId: b.attackId });
    this.onBossHealthCrossed(before, b.health);
  }

  /** Limiares únicos e persistentes: reforços (85% / 50%) e caixa (35%); nunca rerrolados. */
  protected onBossHealthCrossed(before: number, after: number): void {
    const r = this.rs;
    const b = r.boss;
    if (!b) return;
    const run = this.runData;
    const max = b.maxHealth;
    run.boss.reinforcement.batches.forEach((batch, i) => {
      const at = max * batch.thresholdFraction;
      if (before > at && after <= at && i >= r.batchesTriggered && !b.dead) {
        r.batchesTriggered = i + 1;
        let queued = 0;
        for (const kind of ['E001', 'E002'] as EnemyKind[]) {
          for (let k = 0; k < (batch[kind] ?? 0); k++) {
            if (r.reinforcementsIssued + r.reinforcementQueue.length >= run.boss.reinforcement.lifetimeEligibleCap) continue;
            r.reinforcementQueue.push({ kind, emission: { emission: { id: `${BOSS_ROOM_ID}:r${i}:${kind}:${k}`, enemy: kind, pocketStart: 0 }, retryAt: this.tick, instanceId: null } });
            queued++;
          }
        }
        this.emit({ type: 'bossReinforcementsQueued', thresholdFraction: batch.thresholdFraction, queued });
      }
    });
    for (const s of run.boss.supplies) {
      const at = max * s.unlockHealthFraction;
      if (s.unlockHealthFraction >= 1 || !(before > at && after <= at)) continue;
      const crate = this.crates.find((c) => c.instanceId === s.id);
      if (crate && !crate.unlocked) {
        crate.unlocked = true;
        this.emit({ type: 'bossCrateUnlocked', crateId: s.id, health: Math.max(0, after) });
      }
    }
  }

  /** Reforços: até 4 vivos/reservados, 8 IDs elegíveis na luta; só em APPROACH/RECOVERY/WAIT. */
  protected updateReinforcements(): void {
    const r = this.rs;
    const b = r.boss;
    const cfg = this.runData.boss.reinforcement;
    if (!b || b.dead || r.reinforcementQueue.length === 0) return;
    if (!(cfg.materializeDuring as string[]).includes(b.state)) return;
    const pockets = cfg.pockets.map((p) => ({ x: p.x * this.runData.generation.tileSize, y: p.y * this.runData.generation.tileSize }));
    const remaining: ReinforcementEntry[] = [];
    for (const entry of r.reinforcementQueue) {
      const live = this.enemies.filter((e) => e.active && e.origin === 'boss').length;
      const fresh = entry.emission.instanceId === null;
      if (entry.emission.retryAt > this.tick || live >= cfg.simultaneousCap || (fresh && r.reinforcementsIssued >= cfg.lifetimeEligibleCap)) {
        remaining.push(entry);
        continue;
      }
      const radius = this.enemyRadius(entry.kind);
      const k = pockets.findIndex((pt) => this.spawnPointFree(pt, radius, null));
      const pt = k >= 0 ? pockets[k] : undefined;
      if (!pt || !this.createEncounterWarning(entry.emission, pt, `bp${k}`, 'boss', BOSS_ROOM_ID)) {
        entry.emission.retryAt = this.tick + this.ticksOf(this.runData.generation.blockedSpawnRetrySeconds);
        remaining.push(entry);
        continue;
      }
      if (fresh) r.reinforcementsIssued++;
    }
    r.reinforcementQueue = remaining;
  }

  /** Depois de todo o dano do passo: vitória só com P07 viva; morte simultânea fica só na estatística. */
  protected resolveBossOutcome(): void {
    const r = this.rs;
    const b = r.boss;
    if (!b || !b.dead || r.bossResolved) return;
    r.bossResolved = true;
    const alive = this.player.alive && r.flow === 'BOSS';
    // Lacaios vivos e pendentes saem sem moeda, cápsula ou pontos; não reexecuta as mortes.
    let retired = 0;
    for (const e of this.enemies) {
      if (e.active && e.origin === 'boss') {
        e.active = false;
        retired++;
      }
    }
    retired += r.reinforcementQueue.length;
    r.reinforcementQueue = [];
    if (this.rs.activeRoomId === BOSS_ROOM_ID) this.useRoomArena(BOSS_ROOM_ID);
    if (!alive) {
      this.emit({ type: 'bossDefeated', playerAlive: false, rewarded: false, retiredEnemies: retired });
      return;
    }
    const run = this.runData;
    const pts = run.score.bossBasePerFloor * r.floor * ((run.score.bossClassFactors as Record<string, number>)[run.boss.class] ?? 1);
    r.score.bossPoints += pts;
    this.addScore(pts, 'boss');
    this.commitBossReward();
    this.emit({ type: 'bossDefeated', playerAlive: true, rewarded: true, retiredEnemies: retired });
    this.request('SAQUE', 'boss-dead-and-player-alive-same-step-reward-committed');
  }

  protected bossRewardId(): string {
    return `${this.rs.runId}/${this.rs.floor}/B001/survived`;
  }

  /** Recompensa única por rewardId: a rolagem é registrada uma vez e nunca refeita. */
  protected commitBossReward(): RewardRecord | null {
    const r = this.rs;
    const id = this.bossRewardId();
    if (r.rewards.has(id)) {
      this.emit({ type: 'rewardRepeatIgnored', rewardId: id });
      return null;
    }
    const roll = r.bossRewardOverrides.shift() ?? r.rngs.bossReward.next();
    const hasWeapon = roll < this.runData.boss.reward.weaponChance;
    const def = hasWeapon ? this.pickFloorWeapon(r.rngs.bossReward.next()) : null;
    const rec: RewardRecord = { rewardId: id, weaponRoll: roll, weaponDefinitionId: def, weaponInstanceId: def ? `${r.runId}-reward-f${r.floor}-B001` : null, spawned: false };
    r.rewards.set(id, rec);
    this.systemLedger(id, 'reward', { createdInstanceIds: rec.weaponInstanceId ? [rec.weaponInstanceId] : [] });
    return rec;
  }

  /** SAQUE: limpa perigos e projéteis do boss, congela relógios e cria os pickups da recompensa (1 s de bloqueio). */
  protected enterLoot(): void {
    const r = this.rs;
    const run = this.runData;
    for (const q of this.projectiles) q.active = false;
    r.boss?.clearAttackObjects();
    r.lootUnlockTick = this.tick + this.ticksOf(run.flow.lootDelaySeconds);
    this.cancelInteraction('target-invalid');
    const rec = r.rewards.get(this.bossRewardId());
    if (rec && !rec.spawned) this.spawnReward(rec);
    this.useRoomArena(r.activeRoomId);
  }

  /** Grantar de novo o mesmo rewardId (QA/teste): ignorado, sem pickups duplicados. */
  grantBossReward(): boolean {
    if (!this.isRun) return false;
    const rec = this.commitBossReward();
    if (rec && this.rs.flow === 'SAQUE') this.spawnReward(rec);
    this.flushEvents();
    return rec !== null;
  }

  protected spawnReward(rec: RewardRecord): void {
    const r = this.rs;
    const rw = this.runData.boss.reward;
    const ts = this.runData.generation.tileSize;
    const center = { x: rw.position.x * ts, y: rw.position.y * ts };
    const tags = this.cfg.combat.pickupBlockTags;
    const at = (slot: number): Vec2 => {
      const a = (rw.scatterAnglesDegrees[slot] ?? 0) * DEG_TO_RAD;
      const pt = { x: center.x + Math.cos(a) * rw.scatterRadius, y: center.y + Math.sin(a) * rw.scatterRadius };
      const geo = this.roomGeo(r.activeRoomId);
      const onWire = geo.wires.some((w) => circleOverlapsRect(pt.x, pt.y, 0, w));
      const ok = !onWire && !circleBlockedStatic(this.arena, pt.x, pt.y, 0, tags) && !segmentBlocked(this.arena, center.x, center.y, pt.x, pt.y, tags);
      return ok ? pt : (nearestFreePoint(this.arena, pt.x, pt.y, 0, tags) ?? center);
    };
    const unlock = r.lootUnlockTick ?? this.tick;
    let slot = 0;
    for (let i = 0; i < rw.capsules; i++) {
      const p = at(slot++);
      this.addCapsule(p.x, p.y, { source: 'boss', key: `${rec.rewardId}:capsule:${i}`, enemyId: null, crateId: null, collectableTick: unlock });
    }
    const pc = at(slot++);
    this.addCoin(pc.x, pc.y, rw.coins, `${rec.rewardId}:coin`, unlock);
    for (let i = 0; i < rw.hearts; i++) {
      const p = at(slot++);
      this.addHeart(p.x, p.y, null, `${rec.rewardId}:heart:${i}`);
    }
    let weapon: string | null = null;
    if (rec.weaponDefinitionId && rec.weaponInstanceId) {
      const p = at(slot);
      if (this.createFoundWeapon(rec.weaponInstanceId, rec.weaponDefinitionId, p)) weapon = rec.weaponInstanceId;
    }
    rec.spawned = true;
    this.emit({ type: 'rewardGranted', rewardId: rec.rewardId, capsules: rw.capsules, coins: rw.coins, hearts: rw.hearts, weaponInstanceId: weapon });
  }

  // ================================================================ retorno, fim da fatia e morte

  /** Liquidação única (settlementId): bônus do andar, sem dano, descarte do chão e visita 2. */
  protected settleFloor(): void {
    const r = this.rs;
    const id = `${r.runId}/${r.floor}/settlement`;
    if (r.settlementId === id) return;
    r.settlementId = id;
    const sc = this.runData.score;
    const floorPts = sc.floorBasePerFloor * r.floor;
    r.score.settlementPoints += floorPts;
    this.addScore(floorPts, 'settlement');
    let bonus = 0;
    if (!r.score.damagedThisFloor) {
      // 20% só de boss-base + liquidação (+60 no andar 1), em aritmética inteira.
      const base = r.score.bossPoints + floorPts;
      bonus = Math.floor((base * Math.round(sc.noDamageBonusFraction * 100)) / 100);
      r.score.noDamageBonus += bonus;
      this.addScore(bonus, 'no-damage');
    }
    r.floorCompleted = true;
    this.systemLedger(id, 'return-settlement', {});
    const discarded = this.groundWeapons.length;
    for (const g of this.groundWeapons) this.weaponRecords.delete(g.instanceId);
    this.groundWeapons = [];
    this.capsules = [];
    this.hearts = [];
    r.coinPickups = [];
    this.emit({ type: 'floorSettled', settlementId: id, floorPoints: floorPts, noDamageBonus: bonus, discardedWeapons: discarded });
  }

  protected finishSlice(): void {
    const r = this.rs;
    if (r.sliceEnd?.summaryCommitted) return;
    r.sliceEnd = { message: this.runData.sliceEnd.message, summaryCommitted: true };
    this.systemLedger(`${r.runId}/finish-slice`, 'finish-slice', {});
    this.emit({ type: 'sliceCompleted', message: r.sliceEnd.message, score: r.score.total });
  }

  protected buildDeathSummary(): DeathSummary {
    const r = this.rs;
    const run = this.runData;
    return {
      runId: r.runId,
      floor: r.floor,
      environmentName: run.environment.name,
      bossPresent: r.flow === 'BOSS' && !!r.boss && !r.boss.dead,
      bossName: r.flow === 'BOSS' && r.boss ? run.boss.name : null,
      bossDefeatedSameStep: !!r.boss && r.boss.dead && r.boss.deathTick === this.tick,
      noDamage: !r.score.damagedThisFloor,
      cause: this.lastHit,
      topDamageLast5s: this.topDamageContributor(),
      rootSeed: r.rootSeed,
      activeSeconds: r.activeCombatTicks / this.cfg.stepHz,
      score: r.score.total,
      scoreLabel: this.runData.score.label,
      roomId: r.activeRoomId,
      build: this.slots.map((w, slot) => (w ? { slot, instanceId: w.instanceId, definitionId: w.def.id, magazine: w.magazine, reserve: w.reserve } : null)),
      coins: r.coins,
      coinsCollected: r.stats.coinsCollected,
      coinsLostOnGround: r.coinPickups.reduce((n, c) => n + c.value, 0),
      capsulesCollected: r.stats.capsulesCollected,
      capsulesLostOnGround: this.capsules.length,
      kills: r.stats.kills,
    };
  }

  // ================================================================ moedas

  protected addCoin(x: number, y: number, value: number, key: string, collectableTick: number): number {
    const r = this.rs;
    const c: Coin = { id: r.nextCoinId++, key, roomId: r.activeRoomId, x, y, value, ageTicks: 0, bornTick: this.tick, collectableTick };
    r.coinPickups.push(c);
    this.emit({ type: 'coinSpawned', coinId: c.id, key, value, x, y });
    return c.id;
  }

  /** Mesmo relógio, alcance por segmento e barreiras da cápsula; expiração antes da coleta no empate. */
  protected updateCoins(): void {
    const r = this.rs;
    const loot = this.runData.loot;
    const life = this.ticksOf(loot.coinLifetimeActiveSeconds);
    const running = this.pickupClockRunning();
    r.coinPickups = r.coinPickups.filter((c) => {
      if (running && c.bornTick !== this.tick) c.ageTicks++;
      if (c.ageTicks < life) return true;
      this.emit({ type: 'coinExpired', coinId: c.id });
      return false;
    });
    if (!this.collectionAllowed()) return;
    const p = this.player;
    const tags = this.cfg.combat.pickupBlockTags;
    r.coinPickups = r.coinPickups.filter((c) => {
      if (c.roomId !== r.activeRoomId || this.tick < c.collectableTick) return true;
      if (reachable(this.arena, p, c, loot.coinPickupRadius, tags) === null) return true;
      // Saldo inteiro saturado no máximo seguro, sem overflow.
      r.coins = Math.min(loot.moneyMaximum, r.coins + c.value);
      r.stats.coinsCollected += c.value;
      this.emit({ type: 'coinCollected', coinId: c.id, value: c.value, coins: r.coins });
      return false;
    });
  }

  // ================================================================ pontuação

  protected addScore(points: number, reason: 'kill' | 'boss' | 'optional' | 'settlement' | 'no-damage'): void {
    const s = this.rs.score;
    const max = this.runData.score.maximum;
    const next = s.total + points;
    s.saturated = s.saturated || next > max;
    s.total = Math.min(max, next);
    this.emit({ type: 'scoreChanged', total: s.total, delta: points, reason });
  }

  /** Fraco 10 × (1 + 0,1 × min(10, streak)); streak sobe antes; intervalo >= 4 s sem abate zera. */
  protected scoreKill(): void {
    const s = this.rs.score;
    const sc = this.runData.score;
    s.streak = this.tick - s.lastKillTick < this.ticksOf(sc.comboTimeoutSeconds) ? s.streak + 1 : sc.firstKillStack;
    s.lastKillTick = this.tick;
    s.kills++;
    const tenths = 10 + Math.min(sc.comboCap, s.streak) * Math.round(sc.comboIncrement * 10);
    this.addScore(Math.floor((sc.weak * tenths) / 10), 'kill');
  }

  protected updateStreak(): void {
    const s = this.rs.score;
    if (s.streak > 0 && this.tick - s.lastKillTick >= this.ticksOf(this.runData.score.comboTimeoutSeconds)) s.streak = 0;
  }

  // ================================================================ retrato

  override snapshot(): GameSnapshot {
    const s = super.snapshot();
    if (this.isRun) s.run = this.runView();
    return s;
  }

  protected runView(): RunView {
    const r = this.rs;
    const run = this.runData;
    const roomId = r.activeRoomId;
    const geo = this.roomGeo(roomId);
    const active = r.rooms.get(roomId);
    const doors: DoorView[] = geo.doors.map((d) => {
      const edge = this.edgeFrom(roomId, d.port);
      return {
        id: `${roomId}:${d.port}`,
        port: d.port,
        to: roomId === CABIN_ROOM_ID ? 'ENTRADA' : (edge?.to ?? ''),
        locked: active ? this.doorLocked(active, d.port) : false,
        kind: this.doorKind(roomId, d.port),
        anchor: { ...d.anchor },
        opening: { ...d.opening },
      };
    });
    const wires: WireView[] = [];
    if (active) {
      const live = r.flow === 'EXPLORACAO' || r.flow === 'BOSS';
      const ph = this.wirePhase(active);
      active.geo.wires.forEach((rect, i) => wires.push({ id: `${roomId}:wire-${i}`, rect: { ...rect }, phase: live ? ph.phase : 'off', progress: live ? ph.progress : 0 }));
    }
    const term = [...r.rooms.values()].find((k) => k.res.terminal);
    const cont = [...r.rooms.values()].find((k) => k.res.container);
    const b = r.boss;
    const coinLife = this.ticksOf(run.loot.coinLifetimeActiveSeconds);
    const coins: CoinView[] = r.coinPickups.map((c) => ({
      id: c.id,
      key: c.key,
      roomId: c.roomId,
      x: c.x,
      y: c.y,
      value: c.value,
      remainingSeconds: Math.max(0, coinLife - c.ageTicks) / this.cfg.stepHz,
      lifetimeSeconds: run.loot.coinLifetimeActiveSeconds,
    }));
    const sc = r.score;
    return {
      runId: r.runId,
      rootSeed: r.rootSeed,
      contentVersion: run.persistence.contentVersion,
      revision: r.revision,
      save: { ...r.save },
      flowState: r.flow,
      previousState: r.previousState,
      floor: r.floor,
      pendingTransition: r.pending ? { ...r.pending } : null,
      autoAckTransitions: this.autoAckTransitions,
      confirmation: r.confirmation ? { ...r.confirmation } : null,
      map: r.map ? { id: r.map.id, variant: r.map.variant, attempt: r.map.attempt, fallback: r.map.fallback, attemptsTried: r.mapAttemptsTried } : null,
      activeRoomId: roomId,
      rooms: [...r.rooms.values()].map((k) => ({
        roomId: k.plan.roomId,
        role: k.plan.role,
        templateId: k.plan.templateId,
        transform: k.plan.transform,
        visited: k.visited,
        objective: k.plan.objective,
        objectiveComplete: k.objectiveComplete,
        doorsLocked: k.doorsLocked,
        encounter: {
          phase: k.encounter.phase,
          waveIndex: k.encounter.waveIndex + 1,
          totalWaves: k.plan.waves.length,
          pendingEmissions: k.encounter.queue.length,
          spawnWarnings: this.enemies.filter((e) => e.active && e.roomId === k.plan.roomId && e.origin === 'encounter' && e.state === 'SPAWN_WARNING').length,
          alive: this.enemies.filter((e) => e.active && e.roomId === k.plan.roomId && e.origin === 'encounter' && e.state !== 'SPAWN_WARNING').length,
          materialized: k.encounter.materialized,
          killed: k.encounter.killed,
          budget: k.plan.budget,
        },
      })),
      doors,
      wires,
      terminal: term?.res.terminal ? { roomId: term.plan.roomId, x: term.res.terminal.x, y: term.res.terminal.y, active: term.encounter.phase === 'cleared', used: term.terminalUsed } : null,
      container: cont?.res.container
        ? { id: cont.res.container.id, roomId: cont.plan.roomId, x: cont.res.container.position.x, y: cont.res.container.position.y, unlocked: cont.objectiveComplete, opened: cont.containerOpened }
        : null,
      coins: r.coins,
      coinPickups: coins,
      boss: b ? this.bossView(b) : null,
      lootUnlockTick: r.lootUnlockTick,
      rewardIds: [...r.rewards.keys()],
      score: {
        version: run.score.version,
        label: run.score.label,
        total: sc.total,
        saturated: sc.saturated,
        streak: sc.streak,
        multiplierTenths: 10 + Math.min(run.score.comboCap, sc.streak),
        kills: sc.kills,
        bossPoints: sc.bossPoints,
        optionalPoints: sc.optionalPoints,
        settlementPoints: sc.settlementPoints,
        noDamageBonus: sc.noDamageBonus,
        damagedThisFloor: sc.damagedThisFloor,
        accuracy: { activations: sc.activations, activationsWithHit: sc.activationsWithHitCount },
      },
      activeCombatSeconds: r.activeCombatTicks / this.cfg.stepHz,
      death: r.death ? { ...r.death } : null,
      visit: r.visit ? this.visitView(r.visit) : null,
      sliceEnd: r.sliceEnd ? { ...r.sliceEnd } : null,
    };
  }

  /** Visita para a UI, com motivos de bloqueio avaliados sem efeito (mesmas regras de applyTransaction). */
  protected visitView(v: CabinVisit): NonNullable<RunView['visit']> {
    const r = this.rs;
    const run = this.runData;
    const prices = servicePrices(run, v.preparingFloor);
    const probe = (req: Omit<TransactionRequest, 'id' | 'expectedRevision' | 'visitId'>): TransactionRejectReason | null =>
      r.flow === 'CABINE' ? this.previewTransaction({ id: '__preview__', expectedRevision: r.revision, visitId: v.visitId, ...req } as TransactionRequest).reason : 'state';
    const svc = (kind: ServiceKind, tx: EconomicTxKind) => ({ price: prices[kind], remaining: v.consumablesRemaining[kind], blockedReason: probe({ kind: tx }) });
    const warnings: NonNullable<RunView['visit']>['departureWarnings'] = [];
    if (!this.slots.some((k) => k !== null)) warnings.push({ id: `${v.visitId}:no-weapon`, kind: 'no-weapon' });
    if (v.discardedWeaponIds.length > 0) warnings.push({ id: `${v.visitId}:discarded`, kind: 'discarded-weapons' });
    if (!v.hintShown && !v.readOnly) warnings.push({ id: `${v.visitId}:hint`, kind: 'hint-not-shown' });
    return {
      visitId: v.visitId,
      preparingFloor: v.preparingFloor,
      visitIndex: v.visitIndex,
      environmentId: v.environmentId,
      hintId: v.hintId,
      hintText: v.hintText,
      readOnly: v.readOnly,
      sliceEndMessage: v.sliceEndMessage,
      hintShown: v.hintShown,
      // Primeiro encontro com AM01 nesta fatia = primeira visita.
      firstEncounterSymbol: v.visitIndex === 0 && !v.readOnly ? 'wire' : null,
      refreshIndex: v.refreshIndex,
      offers: v.stock.map((o) => ({ ...o, blockedReason: o.purchased ? 'offer-unavailable' : probe({ kind: 'buy-weapon', offerId: o.offerId }) })),
      services: { ammo: svc('ammo', 'buy-ammo'), flask: svc('flask', 'buy-flask'), bandage: svc('bandage', 'bandage'), refresh: svc('refresh', 'refresh') },
      discardedWeaponIds: [...v.discardedWeaponIds],
      sellQuotes: this.slots.flatMap((w, slot) =>
        w
          ? [
              {
                slot,
                instanceId: w.instanceId,
                definitionId: w.def.id,
                value: salePrice(run, { definitionId: w.def.id, acquisitionOrigin: w.acquisitionOrigin, priceActuallyPaid: w.priceActuallyPaid, paidUpgradeCost: w.paidUpgradeCost }, v.preparingFloor),
                origin: w.acquisitionOrigin,
                pricePaid: w.priceActuallyPaid,
                blockedReason: probe({ kind: 'sell-weapon', slot, instanceId: w.instanceId }),
              },
            ]
          : [],
      ),
      departureWarnings: warnings,
      nextFloorPlanId: v.nextFloorPlanId,
    };
  }

  protected bossView(b: BossFight): NonNullable<RunView['boss']> {
    const c = this.runData.boss;
    const attack: NonNullable<RunView['boss']>['attack'] =
      b.state === 'PREPARE_A' || b.state === 'SWING_A'
        ? { kind: 'A', attackId: b.attackId, stage: b.state === 'SWING_A' ? 'active' : 'telegraph', origin: { ...b.commitOrigin }, directionDeg: b.directionDeg(), radius: c.A.range, coneDegrees: c.A.coneDegrees }
        : b.state === 'PREPARE_B' || b.state === 'THROW_B'
          ? { kind: 'B', attackId: b.attackId, stage: b.state === 'THROW_B' ? 'active' : 'telegraph', origin: { ...b.commitOrigin }, directionDeg: b.directionDeg(), radius: c.B.projectileRange, coneDegrees: 0 }
          : null;
    const telegraphDoors: Rect[] =
      b.state === 'PREPARE_B' ? c.B.falseDoors.map((r) => ({ x: r.x * this.runData.generation.tileSize, y: r.y * this.runData.generation.tileSize, w: r.width * this.runData.generation.tileSize, h: r.height * this.runData.generation.tileSize })) : [];
    const res = b.residual;
    return {
      instanceId: b.instanceId,
      x: b.x,
      y: b.y,
      radius: b.radius,
      health: Math.max(0, b.health),
      maxHealth: b.maxHealth,
      state: b.state,
      phase: b.phase,
      pendingPhase: b.pendingPhase,
      armor: b.armor,
      stateProgress: b.stateProgress(this.tick, this.cfg.stepHz),
      facing: b.facing,
      attack,
      armPinPoint: b.armPinPoint ? { ...b.armPinPoint } : null,
      residual: res
        ? { origin: { ...res.origin }, directionDeg: angleOf(res.dir.x, res.dir.y), radius: c.A.range, coneDegrees: c.A.coneDegrees, remainingSeconds: Math.max(0, res.endTick - this.tick) / this.cfg.stepHz }
        : null,
      falseDoors: b.falseDoors.length > 0 ? b.falseDoors.map((f) => ({ ...f.rect })) : telegraphDoors,
      key: b.key ? { id: b.key.id, x: b.key.x, y: b.key.y, angleDeg: angleOf(b.key.dir.x, b.key.dir.y), radius: c.B.projectileRadius } : null,
      reinforcements: {
        issued: this.rs.reinforcementsIssued,
        alive: this.enemies.filter((e) => e.active && e.origin === 'boss').length,
        queued: this.rs.reinforcementQueue.length,
        simultaneousCap: c.reinforcement.simultaneousCap,
        lifetimeCap: c.reinforcement.lifetimeEligibleCap,
        batchesTriggered: this.rs.batchesTriggered,
      },
      defeated: b.dead,
    };
  }

  // ================================================================ persistência (T19)

  protected runStatus(): RunStatus {
    const f = this.rs.flow;
    return f === 'MORTE' ? 'dead' : f === 'FIM_FATIA' ? 'completed-slice' : 'active';
  }

  /** Envelope completo (sem checksum: o WEB canonicaliza e assina). null fora do stage 3. */
  serializeRun(): RunEnvelope | null {
    if (!this.isRun) return null;
    const run = this.runData;
    return {
      schemaVersion: run.persistence.schemaVersion,
      contentVersion: run.persistence.contentVersion,
      scoreVersion: run.score.version,
      runId: this.rs.runId,
      revision: this.rs.revision,
      status: this.runStatus(),
      payload: this.exportPayload(),
    };
  }

  protected exportPayload(): RunPayload {
    const r = this.rs;
    const p = this.player;
    const fin = (n: number): number | null => (Number.isFinite(n) ? n : null);
    const weapon = (w: WeaponInstance) => ({
      instanceId: w.instanceId,
      definitionId: w.def.id,
      family: w.family,
      element: w.element,
      rarity: w.rarity,
      upgradeLevel: w.upgradeLevel,
      affixes: [...w.affixes],
      magazine: w.magazine,
      reserve: w.reserve,
      nextActivationAt: w.readyAt,
      location:
        w.location.kind === 'slot'
          ? { kind: 'slot', slotIndex: w.location.slotIndex }
          : (() => {
              const g = this.groundWeapons.find((k) => k.instanceId === w.instanceId);
              return { kind: 'ground', position: { ...w.location.position }, roomId: g?.roomId ?? '', pickupId: g?.pickupId ?? '' };
            })(),
      acquisitionOrigin: w.acquisitionOrigin,
      priceActuallyPaid: w.priceActuallyPaid,
      paidUpgradeCost: w.paidUpgradeCost,
      reload: w.reload,
      reloadStartAt: w.reloadStartAt,
      reloadEndsAt: w.reloadEndsAt,
    });
    const pe = (q: PendingEmission) => ({ emission: { ...q.emission }, retryAt: q.retryAt, instanceId: q.instanceId });
    const enemies = this.enemies.flatMap((e, poolIndex) =>
      e.active
        ? [
            {
              instanceId: e.id,
              definitionId: e.kind,
              roomId: e.roomId,
              x: e.x,
              y: e.y,
              health: e.health,
              state: e.state,
              stateEnteredAt: this.time - e.stateElapsed,
              lastSeenPosition: { ...e.lastSeen },
              lastSeenAt: e.lastSeenTime,
              committedOrigin: { ...e.commitOrigin },
              committedTarget: { ...e.commitTarget },
              committedDirection: { ...e.commitDir },
              attackId: e.attackId,
              attackHitPlayer: e.attackTested,
              alive: true,
              eligible: e.origin !== 'qa',
              poolIndex,
              kind: e.kind,
              origin: e.origin,
              emissionId: e.emissionId,
              spawnPointId: e.spawnPointId,
              stateElapsed: e.stateElapsed,
              maxHealth: e.maxHealth,
              facing: e.facing,
              frozen: e.frozen,
              spawnOrder: e.spawnOrder,
              repositionSide: e.repositionSide,
              zigzagPhase: e.zigzagPhase,
              hasMemory: e.hasMemory,
              diveReach: { ...e.diveReach },
              diveEnd: { ...e.diveEnd },
              fromWave: e.fromWave,
              armor: e.armor,
              radius: e.radius,
            },
          ]
        : [],
    );
    const projectiles = this.projectiles.flatMap((q, poolIndex) =>
      q.active
        ? [
            {
              instanceId: q.id,
              roomId: r.activeRoomId,
              ownerId: 0,
              ownerTeam: 'player',
              activationId: q.activationId,
              weaponId: q.def.id,
              x: q.x,
              y: q.y,
              angleDegrees: q.angleDeg,
              critical: q.critical,
              travelled: q.traveled,
              hitTargetIds: [...q.hitIds],
              alive: true,
              poolIndex,
              slot: q.slot,
            },
          ]
        : [],
    );
    const sl = this.cfg.survival;
    const pickups = [
      ...this.capsules.map((c) => ({
        instanceId: `capsule:${c.id}`,
        roomId: c.roomId,
        kind: 'capsule',
        sourceId: c.key,
        x: c.x,
        y: c.y,
        value: this.cfg.ammunition.chargesPerCapsule,
        ageTicks: c.ageTicks,
        lifetimeTicks: this.ticksOf(sl.capsules.lifetimeSeconds),
        eligibleFromTick: c.collectableTick,
        id: c.id,
        source: c.source,
        bornTick: c.bornTick,
        enemyId: c.enemyId,
        crateId: c.crateId,
      })),
      ...this.hearts.map((h) => ({
        instanceId: `heart:${h.id}`,
        roomId: h.roomId,
        kind: 'heart',
        sourceId: h.key,
        x: h.x,
        y: h.y,
        value: sl.hearts.health,
        ageTicks: h.ageTicks,
        lifetimeTicks: this.ticksOf(sl.hearts.lifetimeSeconds),
        eligibleFromTick: h.bornTick,
        id: h.id,
        source: '',
        bornTick: h.bornTick,
        enemyId: h.enemyId,
        crateId: null,
      })),
      ...r.coinPickups.map((c) => ({
        instanceId: `coin:${c.id}`,
        roomId: c.roomId,
        kind: 'coin',
        sourceId: c.key,
        x: c.x,
        y: c.y,
        value: c.value,
        ageTicks: c.ageTicks,
        lifetimeTicks: this.ticksOf(this.runData.loot.coinLifetimeActiveSeconds),
        eligibleFromTick: c.collectableTick,
        id: c.id,
        source: '',
        bornTick: c.bornTick,
        enemyId: null,
        crateId: null,
      })),
    ];
    const b = r.boss;
    const liveActivations = new Set(this.projectiles.filter((q) => q.active).map((q) => q.activationId));
    return {
      mode: 'run',
      rootSeed: r.rootSeed,
      rngStates: { combat: r.rngs.combat.getState(), heart: r.rngs.heart.getState(), weapon: r.rngs.weapon.getState(), bossReward: r.rngs.bossReward.getState() },
      floor: r.floor,
      cycle: 0,
      flowState: r.flow,
      previousState: r.previousState,
      paused: this.paused,
      tick: this.tick,
      simulationTime: this.time,
      activeCombatTime: r.activeCombatTicks,
      player: {
        x: p.x,
        y: p.y,
        health: p.health,
        shield: 0,
        aim: { angleDeg: p.aim.angleDeg, sector: p.aim.sector },
        move: { legs: p.legs, moving: p.moving },
        dashCharges: p.dashCharges,
        dashRechargeAt: p.dashRechargeStart,
        dash: { active: p.dashActive, start: fin(p.dashStart), from: { ...p.dashFrom }, to: { ...p.dashTo } },
        protectionUntil: fin(p.postDamageUntil),
        healing: { active: p.healing, start: p.healStart },
        flasks: p.flasks,
        alive: p.alive,
      },
      weaponInstances: [...this.weaponRecords.values()].map(weapon),
      slots: this.slots.map((w) => (w ? w.instanceId : null)),
      activeSlot: this.activeSlot,
      map: r.map ? { plan: r.map, attemptsTried: r.mapAttemptsTried } : null,
      activeRoomId: r.activeRoomId,
      roomStates: [...r.rooms.values()].map((k) => ({
        roomId: k.plan.roomId,
        templateId: k.plan.templateId,
        transform: k.plan.transform,
        visited: k.visited,
        objective: k.plan.objective,
        objectiveComplete: k.objectiveComplete,
        waveIndex: k.encounter.waveIndex,
        waveStatus: k.encounter.phase,
        emissions: k.encounter.queue.map(pe),
        doorsLocked: k.doorsLocked,
        wireStates: { enterTick: k.wireEnterTick, tested: [...k.wireTested] },
        weaponContainerOpened: k.containerOpened,
        timerUntil: k.encounter.timerUntil,
        materialized: k.encounter.materialized,
        killed: k.encounter.killed,
        terminalUsed: k.terminalUsed,
      })),
      encounters: [],
      enemies,
      boss: b
        ? {
            instanceId: b.instanceId,
            x: b.x,
            y: b.y,
            health: b.health,
            state: b.state,
            stateEnteredAt: b.stateTick / this.cfg.stepHz,
            phase: b.phase,
            pendingPhase: b.pendingPhase,
            lastAttack: b.lastAttack,
            patternIndex: b.patternIndex,
            committedOrigin: { ...b.commitOrigin },
            committedTarget: { ...b.commitTarget },
            committedDirection: { ...b.commitDir },
            attackId: b.attackId,
            hitIds: [...b.hitIds],
            reinforcementsIssued: r.reinforcementsIssued,
            reinforcementsPending: r.reinforcementQueue.map((q) => ({ kind: q.kind, emission: pe(q.emission) })),
            rewardCommitted: r.bossResolved,
            defeatedForStats: b.dead,
            stateTick: b.stateTick,
            phase2First: b.phase2First,
            attackKind: b.attackKind,
            attackTested: b.attackTested,
            armPinPoint: b.armPinPoint ? { ...b.armPinPoint } : null,
            residual: b.residual ? { attackId: b.residual.attackId, origin: { ...b.residual.origin }, dir: { ...b.residual.dir }, startTick: b.residual.startTick, endTick: b.residual.endTick } : null,
            falseDoors: b.falseDoors.map((d) => ({ id: d.id, rect: { ...d.rect } })),
            falseDoorsUntilTick: b.falseDoorsUntilTick,
            key: b.key ? { id: b.key.id, attackId: b.key.attackId, x: b.key.x, y: b.key.y, dir: { ...b.key.dir }, traveled: b.key.traveled } : null,
            facing: b.facing,
            dead: b.dead,
            deathTick: b.deathTick,
            batchesTriggered: r.batchesTriggered,
          }
        : null,
      projectiles,
      hazards: [],
      pickups,
      crates: this.crates.map((c) => ({
        instanceId: c.instanceId,
        roomId: c.roomId,
        x: c.x,
        y: c.y,
        capsules: c.capsules,
        unlocked: c.unlocked,
        opened: c.opened,
        spawnedCapsuleIds: [...c.capsuleIds],
        radii: [...c.radii],
        angles: [...c.angles],
      })),
      cabinVisit: r.visit
        ? {
            visitId: r.visit.visitId,
            preparingFloor: r.visit.preparingFloor,
            visitIndex: r.visit.visitIndex,
            environmentId: r.visit.environmentId,
            hintId: r.visit.hintId,
            hintShown: r.visit.hintShown,
            stock: r.visit.stock.map((o) => ({ ...o })),
            purchasedOfferIds: [...r.visit.purchasedOfferIds],
            consumablesRemaining: { ...r.visit.consumablesRemaining },
            refreshUsed: r.visit.refreshUsed,
            discardedWeaponIds: [...r.visit.discardedWeaponIds],
            readOnly: r.visit.readOnly,
            nextFloorPlanId: r.visit.nextFloorPlanId,
            hintText: r.visit.hintText,
            sliceEndMessage: r.visit.sliceEndMessage,
            refreshIndex: r.visit.refreshIndex,
          }
        : null,
      nextFloorPlan: r.visit ? { id: r.visit.nextFloorPlanId, floor: r.visit.preparingFloor, environmentId: r.visit.environmentId } : null,
      coins: r.coins,
      transactions: [...r.ledger.values()].map((t) => ({ ...t, effects: { ...t.effects }, result: { ...t.result } })),
      rewardLedger: [...r.rewards.values()].map((k) => ({ ...k })),
      score: {
        total: r.score.total,
        saturated: r.score.saturated,
        streak: r.score.streak,
        lastKillTick: fin(r.score.lastKillTick),
        kills: r.score.kills,
        bossPoints: r.score.bossPoints,
        optionalPoints: r.score.optionalPoints,
        settlementPoints: r.score.settlementPoints,
        noDamageBonus: r.score.noDamageBonus,
        damagedThisFloor: r.score.damagedThisFloor,
        activations: r.score.activations,
        activationsWithHitCount: r.score.activationsWithHitCount,
        liveHitActivationIds: [...r.score.activationsWithHit].filter((id) => liveActivations.has(id)),
      },
      stats: {
        coinsCollected: r.stats.coinsCollected,
        capsulesCollected: r.stats.capsulesCollected,
        kills: r.stats.kills,
        killedTotal: this.killedTotal,
        materializedTotal: this.materializedTotal,
        rewardedEnemyIds: [...this.rewardedEnemyIds],
        lastHit: this.lastHit ? { ...this.lastHit, label: this.lastHit.label ?? null } : null,
        settlementId: r.settlementId,
        floorCompleted: r.floorCompleted,
        optionalBonusGiven: r.optionalBonusGiven,
        death: r.death ? JSON.parse(JSON.stringify(r.death)) : null,
        sliceEnd: r.sliceEnd ? { ...r.sliceEnd } : null,
        runId: r.runId,
      },
      damageHistory: this.damageLog.map((d) => ({ time: d.time, attackName: d.attackName, enemyName: d.enemyName, amount: d.amount, label: d.label ?? null })),
      idCounters: {
        nextEnemyId: this.nextEnemyId,
        nextProjectileId: this.nextProjectileId,
        nextActivationId: this.nextActivationId,
        nextCapsuleId: this.nextCapsuleId,
        nextHeartId: this.nextHeartId,
        nextQaId: this.nextQaId,
        nextAttackId: this.nextAttackId,
        spawnOrder: this.spawnOrder,
        nextCoinId: r.nextCoinId,
        transitionSeq: r.transitionSeq,
        confirmationSeq: r.confirmationSeq,
        visitIndex: r.visitIndex,
        capsuleCapacity: this.capsuleCapacity,
        heartCapacity: this.heartCapacity,
        usedWeaponInstanceIds: [...this.usedInstanceIds],
      },
      pendingTransition: r.pending ? { ...r.pending } : null,
      lootUnlockAt: r.lootUnlockTick,
    };
  }

  /** Esquema completo do envelope + coerência (referências, capacidades, sala, mapa regenerado pela seed). */
  validateRun(env: RunEnvelope): RestoreResult {
    const cfg = this.cfg.run ? this.cfg : loadConfig({ stage: 3 });
    return validateEnvelope(cfg, env);
  }

  /** Restaura em local: valida, aplica numa simulação descartável e só então no estado vivo. Começa pausada. */
  restoreRun(env: RunEnvelope): RestoreResult {
    const cfg = this.cfg.run ? this.cfg : loadConfig({ stage: 3 });
    const check = validateEnvelope(cfg, env);
    if (!check.ok) return check;
    try {
      const scratch = new RunSimulation(cfg, (env.payload as { rootSeed: number }).rootSeed);
      scratch.importEnvelope(env);
    } catch (err) {
      return { ok: false, errors: [`restauração: ${(err as Error).message}`] };
    }
    if (!this.isRun) {
      this.cfg = cfg;
      this.reconfigure(cfg);
    }
    this.importEnvelope(env);
    this.flushEvents();
    return { ok: true, errors: [] };
  }

  /** Aplica um envelope já validado. */
  protected importEnvelope(env: RunEnvelope): void {
    const P = env.payload as unknown as PayloadShape;
    // Base limpa da mesma seed (cria rs, rngs e cabine); depois cada campo vem do payload.
    this.reset(P.rootSeed);
    const r = this.rs;
    const run = this.runData;
    const nn = (v: number | null): number => (v === null ? -Infinity : v);
    this.pendingEvents = [];
    this.tick = P.tick;
    r.runId = env.runId;
    r.revision = env.revision;
    r.rngs.combat.setState(P.rngStates.combat);
    r.rngs.heart.setState(P.rngStates.heart);
    r.rngs.weapon.setState(P.rngStates.weapon);
    r.rngs.bossReward.setState(P.rngStates.bossReward);
    r.floor = P.floor;
    r.flow = P.flowState;
    r.previousState = P.previousState;
    r.activeCombatTicks = P.activeCombatTime;
    // Jogador.
    const p = this.player;
    const pl = P.player;
    p.x = pl.x;
    p.y = pl.y;
    p.health = pl.health;
    p.alive = pl.alive;
    p.aim = { angleDeg: pl.aim.angleDeg, sector: pl.aim.sector };
    p.legs = pl.move.legs;
    p.moving = pl.move.moving;
    p.dashCharges = pl.dashCharges;
    p.dashRechargeStart = pl.dashRechargeAt;
    p.dashActive = pl.dash.active;
    p.dashStart = nn(pl.dash.start);
    p.dashFrom = { ...pl.dash.from };
    p.dashTo = { ...pl.dash.to };
    p.postDamageUntil = nn(pl.protectionUntil);
    p.healing = pl.healing.active;
    p.healStart = pl.healing.start;
    p.flasks = pl.flasks;
    // Armas: registros autoritativos; chão e espaços referenciam por ID.
    this.weaponRecords.clear();
    this.usedInstanceIds = new Set(P.idCounters.usedWeaponInstanceIds);
    this.groundWeapons = [];
    for (const w of P.weaponInstances) {
      const loc: WeaponInstance['location'] = w.location.kind === 'slot' ? { kind: 'slot', slotIndex: w.location.slotIndex } : { kind: 'ground', position: { ...w.location.position } };
      const def = this.cfg.weapons[w.definitionId];
      const meta = this.cfg.survival.weaponMeta[w.definitionId];
      const rec = createWeaponInstance({
        instanceId: w.instanceId,
        def,
        meta,
        magazine: w.magazine,
        reserve: w.reserve,
        location: loc,
        nextActivationAt: w.nextActivationAt,
        affixes: [...w.affixes],
        acquisitionOrigin: w.acquisitionOrigin,
        priceActuallyPaid: w.priceActuallyPaid,
      });
      if (!rec) throw new Error(`arma inválida ${w.instanceId}`);
      rec.reload = w.reload;
      rec.reloadStartAt = w.reloadStartAt;
      rec.reloadEndsAt = w.reloadEndsAt;
      rec.paidUpgradeCost = w.paidUpgradeCost;
      this.weaponRecords.set(rec.instanceId, rec);
      this.usedInstanceIds.add(rec.instanceId);
      if (w.location.kind === 'ground') this.groundWeapons.push({ pickupId: w.location.pickupId, instanceId: w.instanceId, roomId: w.location.roomId, x: w.location.position.x, y: w.location.position.y });
    }
    this.slots = P.slots.map((id) => (id === null ? null : (this.weaponRecords.get(id) ?? null)));
    this.activeSlot = P.activeSlot;
    // Mapa e salas (geometria derivada do plano; estado do payload).
    r.map = null;
    r.rooms = new Map();
    this.crates = [];
    if (P.map) {
      r.map = P.map.plan;
      r.mapAttemptsTried = P.map.attemptsTried;
      for (const plan of r.map.rooms) {
        const st = P.roomStates.find((k) => k.roomId === plan.roomId);
        if (!st) throw new Error(`sala ${plan.roomId} sem estado`);
        const geo = geometryOf(this.cfg, plan);
        r.rooms.set(plan.roomId, {
          plan,
          geo,
          res: roomResources(this.cfg, plan),
          visited: st.visited,
          objectiveComplete: st.objectiveComplete,
          doorsLocked: st.doorsLocked,
          encounter: { phase: st.waveStatus, waveIndex: st.waveIndex, timerUntil: st.timerUntil, queue: st.emissions.map((q) => ({ emission: { ...q.emission }, retryAt: q.retryAt, instanceId: q.instanceId })), materialized: st.materialized, killed: st.killed },
          wireEnterTick: st.wireStates.enterTick,
          wireTested: [...st.wireStates.tested],
          terminalUsed: st.terminalUsed,
          containerOpened: st.weaponContainerOpened,
        });
      }
    }
    this.crates = P.crates.map((c) => ({ instanceId: c.instanceId, roomId: c.roomId, x: c.x, y: c.y, opened: c.opened, capsuleIds: [...c.spawnedCapsuleIds], capsules: c.capsules, radii: [...c.radii], angles: [...c.angles], unlocked: c.unlocked }));
    r.activeRoomId = P.activeRoomId;
    // Inimigos e projéteis voltam aos mesmos índices do pool.
    for (const e of this.enemies) e.active = false;
    for (const q of P.enemies) {
      const e = this.enemies[q.poolIndex];
      if (!e) throw new Error(`pool de inimigos sem índice ${q.poolIndex}`);
      Object.assign(e, {
        id: q.instanceId,
        active: true,
        kind: q.kind,
        radius: q.radius,
        armor: q.armor,
        origin: q.origin,
        emissionId: q.emissionId,
        roomId: q.roomId,
        commitTarget: { ...q.committedTarget },
        diveReach: { ...q.diveReach },
        diveEnd: { ...q.diveEnd },
        state: q.state,
        stateElapsed: q.stateElapsed,
        x: q.x,
        y: q.y,
        health: q.health,
        maxHealth: q.maxHealth,
        spawnPointId: q.spawnPointId,
        fromWave: q.fromWave,
        spawnOrder: q.spawnOrder,
        frozen: q.frozen,
        hasMemory: q.hasMemory,
        lastSeen: { ...q.lastSeenPosition },
        lastSeenTime: q.lastSeenAt,
        commitOrigin: { ...q.committedOrigin },
        commitDir: { ...q.committedDirection },
        attackId: q.attackId,
        attackTested: q.attackHitPlayer,
        repositionSide: q.repositionSide,
        facing: q.facing,
        zigzagPhase: q.zigzagPhase,
      });
    }
    for (const q of this.projectiles) q.active = false;
    for (const q of P.projectiles) {
      const proj = this.projectiles[q.poolIndex];
      if (!proj) throw new Error(`pool de projéteis sem índice ${q.poolIndex}`);
      const dir = dirFromDeg(q.angleDegrees);
      Object.assign(proj, {
        id: q.instanceId,
        active: true,
        activationId: q.activationId,
        slot: q.slot,
        def: this.cfg.weapons[q.weaponId],
        x: q.x,
        y: q.y,
        dirX: dir.x,
        dirY: dir.y,
        angleDeg: q.angleDegrees,
        traveled: q.travelled,
        hitIds: [...q.hitTargetIds],
        critical: q.critical,
      });
    }
    // Pickups (idade em passos inteiros; relógio global do andar).
    this.capsules = [];
    this.hearts = [];
    r.coinPickups = [];
    for (const k of P.pickups) {
      if (k.kind === 'capsule') {
        this.capsules.push({ id: k.id, key: k.sourceId, source: k.source as Capsule['source'], roomId: k.roomId, x: k.x, y: k.y, ageTicks: k.ageTicks, bornTick: k.bornTick, collectableTick: k.eligibleFromTick, enemyId: k.enemyId, crateId: k.crateId });
      } else if (k.kind === 'heart') {
        this.hearts.push({ id: k.id, key: k.sourceId, roomId: k.roomId, x: k.x, y: k.y, ageTicks: k.ageTicks, bornTick: k.bornTick, enemyId: k.enemyId });
      } else {
        r.coinPickups.push({ id: k.id, key: k.sourceId, roomId: k.roomId, x: k.x, y: k.y, value: k.value, ageTicks: k.ageTicks, bornTick: k.bornTick, collectableTick: k.eligibleFromTick });
      }
    }
    // Boss.
    r.boss = null;
    const B = P.boss;
    if (B) {
      const room = r.rooms.get(BOSS_ROOM_ID);
      const b = new BossFight(run.boss, room?.res.bossStart ?? { x: B.x, y: B.y }, B.stateTick, B.instanceId, {
        introSeconds: run.generation.spawnWarningSeconds,
        tileSize: run.generation.tileSize,
      });
      Object.assign(b, {
        x: B.x,
        y: B.y,
        health: B.health,
        state: B.state,
        stateTick: B.stateTick,
        phase: B.phase,
        pendingPhase: B.pendingPhase,
        patternIndex: B.patternIndex,
        lastAttack: B.lastAttack,
        phase2First: B.phase2First,
        commitOrigin: { ...B.committedOrigin },
        commitDir: { ...B.committedDirection },
        commitTarget: { ...B.committedTarget },
        attackId: B.attackId,
        attackKind: B.attackKind,
        attackTested: B.attackTested,
        armPinPoint: B.armPinPoint ? { ...B.armPinPoint } : null,
        residual: B.residual ? { ...B.residual, origin: { ...B.residual.origin }, dir: { ...B.residual.dir } } : null,
        falseDoors: B.falseDoors.map((d) => ({ id: d.id, rect: { ...d.rect } })),
        falseDoorsUntilTick: B.falseDoorsUntilTick,
        key: B.key ? { ...B.key, dir: { ...B.key.dir } } : null,
        facing: B.facing,
        dead: B.dead,
        deathTick: B.deathTick,
        coverChanged: false,
      });
      b.hitIds.length = 0;
      b.hitIds.push(...B.hitIds);
      r.boss = b;
      r.bossResolved = B.rewardCommitted;
      r.reinforcementsIssued = B.reinforcementsIssued;
      r.batchesTriggered = B.batchesTriggered;
      r.reinforcementQueue = B.reinforcementsPending.map((q) => ({ kind: q.kind, emission: { emission: { ...q.emission.emission }, retryAt: q.emission.retryAt, instanceId: q.emission.instanceId } }));
    }
    // Cabine, economia, recompensas, pontuação, estatísticas e contadores.
    const V = P.cabinVisit;
    r.visit = V ? { ...V, stock: V.stock.map((o) => ({ ...o })), purchasedOfferIds: [...V.purchasedOfferIds], consumablesRemaining: { ...V.consumablesRemaining }, discardedWeaponIds: [...V.discardedWeaponIds] } : null;
    r.coins = P.coins;
    r.ledger = new Map(P.transactions.map((t) => [t.id, { ...t, effects: { ...t.effects }, result: { ...(t.result as TransactionResult) } }]));
    r.rewards = new Map(P.rewardLedger.map((k) => [k.rewardId, { ...k }]));
    const sc = P.score;
    r.score = {
      total: sc.total,
      saturated: sc.saturated,
      streak: sc.streak,
      lastKillTick: nn(sc.lastKillTick),
      kills: sc.kills,
      bossPoints: sc.bossPoints,
      optionalPoints: sc.optionalPoints,
      settlementPoints: sc.settlementPoints,
      noDamageBonus: sc.noDamageBonus,
      damagedThisFloor: sc.damagedThisFloor,
      activations: sc.activations,
      activationsWithHit: new Set(sc.liveHitActivationIds),
      activationsWithHitCount: sc.activationsWithHitCount,
    };
    const st = P.stats;
    r.stats = { coinsCollected: st.coinsCollected, capsulesCollected: st.capsulesCollected, kills: st.kills };
    this.killedTotal = st.killedTotal;
    this.materializedTotal = st.materializedTotal;
    this.rewardedEnemyIds = new Set(st.rewardedEnemyIds);
    this.lastHit = st.lastHit ? { attackName: st.lastHit.attackName, enemyName: st.lastHit.enemyName, amount: st.lastHit.amount, ...(st.lastHit.label !== null ? { label: st.lastHit.label } : {}) } : null;
    r.settlementId = st.settlementId;
    r.floorCompleted = st.floorCompleted;
    r.optionalBonusGiven = st.optionalBonusGiven;
    r.death = st.death;
    r.sliceEnd = st.sliceEnd;
    this.damageLog = P.damageHistory.map((d) => ({ time: d.time, attackName: d.attackName, enemyName: d.enemyName, amount: d.amount, ...(d.label !== null ? { label: d.label } : {}) }));
    const c = P.idCounters;
    this.nextEnemyId = c.nextEnemyId;
    this.nextProjectileId = c.nextProjectileId;
    this.nextActivationId = c.nextActivationId;
    this.nextCapsuleId = c.nextCapsuleId;
    this.nextHeartId = c.nextHeartId;
    this.nextQaId = c.nextQaId;
    this.nextAttackId = c.nextAttackId;
    this.spawnOrder = c.spawnOrder;
    r.nextCoinId = c.nextCoinId;
    r.transitionSeq = c.transitionSeq;
    r.confirmationSeq = c.confirmationSeq;
    r.visitIndex = c.visitIndex;
    this.capsuleCapacity = c.capsuleCapacity;
    this.heartCapacity = c.heartCapacity;
    r.pending = P.pendingTransition ? { ...P.pendingTransition } : null;
    r.lootUnlockTick = P.lootUnlockAt;
    // Entrada física, hold, comparação, confirmação e fila de ações não sobrevivem (exigem nova entrada).
    r.confirmation = null;
    this.comparison = null;
    this.holdStart = null;
    this.pendingPress = false;
    this.requiresRelease = false;
    this.actions = [];
    this.wasFireHeld = false;
    this.lastFireBlocked = false;
    this.input = { moveX: 0, moveY: 0, aimX: p.x, aimY: p.y, fire: false, interact: false };
    r.save = { immediateReason: null, dirtySinceTick: null, lastSavedTick: this.tick };
    this.useRoomArena(r.activeRoomId);
    // Restauração começa pausada (spec "O que precisa sobreviver").
    this.paused = true;
    this.pendingEvents = [];
    this.emit({ type: 'runRestored', runId: r.runId, revision: r.revision, flowState: r.flow });
  }

  // ================================================================ QA

  override setWavesEnabled(enabled: boolean): void {
    super.setWavesEnabled(enabled);
    if (!this.isRun) return;
    this.waves.setEnabled(false);
    this.rs.encountersEnabled = enabled;
    if (!enabled) {
      for (const e of this.enemies) if (e.active && e.origin === 'encounter' && e.state === 'SPAWN_WARNING') e.active = false;
    }
  }

  override spawnTestEnemy(x: number, y: number, options: { health?: number; frozen?: boolean; kind?: EnemyKind } = {}): number | null {
    const id = super.spawnTestEnemy(x, y, options);
    if (id === null || options.kind !== 'E002' || !this.isRun) return id;
    const e = this.enemies.find((k) => k.active && k.id === id);
    if (e) {
      this.configureKind(e, 'E002');
      if (options.health !== undefined) {
        e.health = options.health;
        e.maxHealth = options.health;
      }
    }
    return id;
  }

  qaGenerateMap(seed: number, options: { rejectAttempts?: number; corruptFallback?: boolean } = {}): QaGenerateMapResult {
    const cfg = this.cfg.run ? this.cfg : loadConfig({ stage: 3 });
    const res = generateFloorMap(cfg, seed >>> 0, options);
    return {
      ok: res.ok,
      error: res.ok ? null : res.error,
      attemptsTried: res.attemptsTried,
      failures: res.failures,
      map: res.ok ? describeMap(cfg, res.map) : null,
    };
  }

  qaListMap(): ReturnType<typeof describeMap> | null {
    return this.isRun && this.rs.map ? describeMap(this.cfg, this.rs.map) : null;
  }

  qaValidateMap(): QaValidationReport | null {
    return this.isRun && this.rs.map ? validateFloorMap(this.cfg, this.rs.map) : null;
  }

  qaGoToRoom(roomId: string): boolean {
    if (!this.isRun) return false;
    const r = this.rs;
    if (r.flow === 'CABINE') this.qaGoToState('EXPLORACAO');
    const room = r.rooms.get(roomId);
    if (!room || r.flow !== 'EXPLORACAO' || roomId === BOSS_ROOM_ID) return false;
    const arrival = room.res.playerEntry ?? room.geo.doors[0]?.arrival;
    if (!arrival) return false;
    this.enterRoom(roomId, null, arrival);
    this.flushEvents();
    return true;
  }

  /** Resolve a sala sem recompensa: fila e vivos saem; objetivo concluído (terminal incluso). */
  qaCompleteRoom(roomId?: string): boolean {
    if (!this.isRun) return false;
    const r = this.rs;
    const room = r.rooms.get(roomId ?? r.activeRoomId);
    if (!room || room.plan.role === 'boss') return false;
    for (const e of this.enemies) if (e.active && e.roomId === room.plan.roomId && e.origin === 'encounter') e.active = false;
    room.encounter.queue = [];
    room.encounter.phase = room.plan.waves.length > 0 ? 'cleared' : 'none';
    room.encounter.waveIndex = room.plan.waves.length - 1;
    room.doorsLocked = false;
    if (room.res.terminal) room.terminalUsed = true;
    room.visited = true;
    this.completeObjective(room);
    if (r.activeRoomId === room.plan.roomId) this.useRoomArena(room.plan.roomId);
    this.flushEvents();
    return true;
  }

  /** Leva a tentativa a um estado pelo caminho válido (sem pular regras de recompensa/limiar). */
  qaGoToState(state: FlowState): void {
    if (!this.isRun) return;
    const r = this.rs;
    const guard = 32;
    const ack = (): void => {
      for (let i = 0; i < 4 && r.pending; i++) this.ackTransition(r.pending.id);
    };
    for (let i = 0; i < guard && r.flow !== state; i++) {
      if (!this.player.alive && state !== 'MORTE') return;
      if (r.pending) {
        ack();
        continue;
      }
      switch (r.flow) {
        case 'MENU':
          this.reset(r.rootSeed);
          break;
        case 'CABINE':
          if (state === 'MORTE') {
            this.setPlayerHealth(0);
            break;
          }
          if ((r.visit?.preparingFloor ?? 1) >= this.runData.sliceEnd.preparingFloor) {
            this.request('FIM_FATIA', 'confirm-departure-floor-2');
          } else if (this.prepareMap()) {
            this.request('ENTRADA', 'confirm-departure-floor-1');
          } else {
            return;
          }
          ack();
          break;
        case 'ENTRADA':
          ack();
          break;
        case 'EXPLORACAO':
          if (state === 'MORTE') {
            this.setPlayerHealth(0);
            break;
          }
          for (const room of r.rooms.values()) if (room.plan.role !== 'boss' && room.plan.role !== 'optional') this.qaCompleteRoom(room.plan.roomId);
          this.request('BOSS', 'mandatory-objectives-complete-and-arena-entry-confirmed');
          ack();
          break;
        case 'BOSS':
          if (state === 'MORTE') {
            this.setPlayerHealth(0);
            break;
          }
          this.qaKillBoss();
          ack();
          break;
        case 'SAQUE':
          if (state === 'MORTE') return;
          if (r.lootUnlockTick !== null && this.tick < r.lootUnlockTick) this.tick = r.lootUnlockTick;
          this.request('RETORNO', 'after-loot-delay-confirm-return');
          ack();
          break;
        case 'RETORNO':
          ack();
          break;
        default:
          return;
      }
    }
    this.flushEvents();
  }

  qaKillBoss(): boolean {
    const b = this.isRun ? this.rs.boss : null;
    if (!b || b.dead) return false;
    const before = b.health;
    b.kill(this.tick);
    this.onBossHealthCrossed(before, b.health);
    this.resolveBossOutcome();
    this.processPendingTransition();
    this.flushEvents();
    return true;
  }

  qaSetBossHealth(health: number): boolean {
    const b = this.isRun ? this.rs.boss : null;
    if (!b || b.dead || !Number.isFinite(health)) return false;
    const before = b.health;
    const h = Math.min(b.maxHealth, health);
    if (h <= 0) return this.qaKillBoss();
    b.health = h;
    if (b.phase === 1 && !b.pendingPhase && h <= b.phaseThresholdHealth()) b.pendingPhase = true;
    if (h < before) this.onBossHealthCrossed(before, h);
    this.flushEvents();
    return true;
  }

  qaSetCoins(coins: number): void {
    if (this.isRun && Number.isSafeInteger(coins) && coins >= 0) this.rs.coins = Math.min(this.runData.loot.moneyMaximum, coins);
  }

  setNextBossRewardRolls(values: number[]): void {
    if (this.isRun) this.rs.bossRewardOverrides = values.filter((v) => Number.isFinite(v));
  }

  /** Para testes: estado interno somente leitura. */
  get runState(): Readonly<RunState> {
    return this.rs;
  }

  get boss(): BossFight | null {
    return this.isRun ? this.rs.boss : null;
  }
}

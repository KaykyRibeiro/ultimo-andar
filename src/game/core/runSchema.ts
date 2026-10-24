// Validação do envelope/payload da tentativa (T19). Lista permitida de campos por registro (persistence.ts),
// limites de etapa3.json/persistence e coerência: referências, capacidades, sala, mapa igual ao regenerado pela seed.
import type { FlowState, RestoreResult, RunEnvelope, WeaponId } from '../../shared/contract';
import type { GameConfig } from '../config';
import { generateFloorMap, type FloorMap } from './mapgen';
import type { PendingEmission } from './run';
import {
  any,
  arrayOf,
  bool,
  canonicalJson,
  envelopeBytes,
  envelopeChecksum,
  int,
  nat,
  nonNeg,
  nullable,
  num,
  obj,
  oneOf,
  recordSchemas,
  str,
  uint32,
  vec,
  type Check,
} from './persistence';

interface WeaponRec {
  instanceId: string;
  definitionId: WeaponId;
  family: string;
  element: string;
  rarity: string;
  upgradeLevel: number;
  affixes: unknown[];
  magazine: number;
  reserve: number;
  nextActivationAt: number;
  location: { kind: 'slot'; slotIndex: number } | { kind: 'ground'; position: { x: number; y: number }; roomId: string; pickupId: string };
  acquisitionOrigin: 'initial' | 'found' | 'purchased' | 'qa';
  priceActuallyPaid: number | null;
  paidUpgradeCost: number;
  reload: 'none' | 'waiting-cadence' | 'reloading';
  reloadStartAt: number;
  reloadEndsAt: number;
}

interface Vec {
  x: number;
  y: number;
}

/** Forma do payload depois de validado (tipos usados pela restauração). */
export interface PayloadShape {
  mode: 'run';
  rootSeed: number;
  rngStates: { combat: number; heart: number; weapon: number; bossReward: number };
  floor: number;
  cycle: number;
  flowState: FlowState;
  previousState: FlowState | null;
  paused: boolean;
  tick: number;
  simulationTime: number;
  activeCombatTime: number;
  player: {
    x: number;
    y: number;
    health: number;
    shield: number;
    aim: { angleDeg: number; sector: number };
    move: { legs: number; moving: boolean };
    dashCharges: number;
    dashRechargeAt: number;
    dash: { active: boolean; start: number | null; from: Vec; to: Vec };
    protectionUntil: number | null;
    healing: { active: boolean; start: number };
    flasks: number;
    alive: boolean;
  };
  weaponInstances: WeaponRec[];
  slots: Array<string | null>;
  activeSlot: number;
  map: { plan: FloorMap; attemptsTried: number } | null;
  activeRoomId: string;
  roomStates: Array<{
    roomId: string;
    templateId: string;
    transform: 'identity' | 'mirror-y';
    visited: boolean;
    objective: string;
    objectiveComplete: boolean;
    waveIndex: number;
    waveStatus: 'none' | 'idle' | 'entry-delay' | 'active' | 'between-waves' | 'cleared';
    emissions: PendingEmission[];
    doorsLocked: boolean;
    wireStates: { enterTick: number; tested: number[] };
    weaponContainerOpened: boolean;
    timerUntil: number;
    materialized: number;
    killed: number;
    terminalUsed: boolean;
  }>;
  encounters: unknown[];
  enemies: Array<{
    instanceId: number;
    definitionId: 'E001' | 'E002';
    roomId: string;
    x: number;
    y: number;
    health: number;
    state: 'SPAWN_WARNING' | 'IDLE' | 'CHASE' | 'TELEGRAPH' | 'ATTACK' | 'RECOVERY' | 'REPOSITION' | 'APPROACH' | 'DIVE' | 'LANDED';
    stateEnteredAt: number;
    lastSeenPosition: Vec;
    lastSeenAt: number;
    committedOrigin: Vec;
    committedTarget: Vec;
    committedDirection: Vec;
    attackId: number;
    attackHitPlayer: boolean;
    alive: boolean;
    eligible: boolean;
    poolIndex: number;
    kind: 'E001' | 'E002';
    origin: 'wave' | 'encounter' | 'boss' | 'qa';
    emissionId: string | null;
    spawnPointId: string | null;
    stateElapsed: number;
    maxHealth: number;
    facing: number;
    frozen: boolean;
    spawnOrder: number;
    repositionSide: 1 | -1;
    zigzagPhase: number;
    hasMemory: boolean;
    diveReach: Vec;
    diveEnd: Vec;
    fromWave: boolean;
    armor: number;
    radius: number;
  }>;
  boss: {
    instanceId: string;
    x: number;
    y: number;
    health: number;
    state: 'INTRO' | 'APPROACH' | 'PREPARE_A' | 'SWING_A' | 'ARM_PINNED' | 'FOLLOW_THROUGH' | 'PREPARE_B' | 'THROW_B' | 'RECOVERY' | 'WAIT' | 'PHASE_TRANSITION' | 'DEAD';
    stateEnteredAt: number;
    phase: 1 | 2;
    pendingPhase: boolean;
    lastAttack: 'A' | 'B' | null;
    patternIndex: number;
    committedOrigin: Vec;
    committedTarget: Vec;
    committedDirection: Vec;
    attackId: number;
    hitIds: number[];
    reinforcementsIssued: number;
    reinforcementsPending: Array<{ kind: 'E001' | 'E002'; emission: PendingEmission }>;
    rewardCommitted: boolean;
    defeatedForStats: boolean;
    stateTick: number;
    phase2First: 'A' | 'B';
    attackKind: 'A' | 'B' | null;
    attackTested: boolean;
    armPinPoint: Vec | null;
    residual: { attackId: number; origin: Vec; dir: Vec; startTick: number; endTick: number } | null;
    falseDoors: Array<{ id: string; rect: { x: number; y: number; w: number; h: number } }>;
    falseDoorsUntilTick: number;
    key: { id: number; attackId: number; x: number; y: number; dir: Vec; traveled: number } | null;
    facing: number;
    dead: boolean;
    deathTick: number;
    batchesTriggered: number;
  } | null;
  projectiles: Array<{
    instanceId: number;
    roomId: string;
    activationId: number;
    weaponId: WeaponId;
    x: number;
    y: number;
    angleDegrees: number;
    critical: boolean;
    travelled: number;
    hitTargetIds: number[];
    poolIndex: number;
    slot: number;
  }>;
  hazards: unknown[];
  pickups: Array<{
    instanceId: string;
    roomId: string;
    kind: 'capsule' | 'heart' | 'coin';
    sourceId: string;
    x: number;
    y: number;
    value: number;
    ageTicks: number;
    lifetimeTicks: number;
    eligibleFromTick: number;
    id: number;
    source: string;
    bornTick: number;
    enemyId: number | null;
    crateId: string | null;
  }>;
  crates: Array<{ instanceId: string; roomId: string; x: number; y: number; capsules: number; unlocked: boolean; opened: boolean; spawnedCapsuleIds: number[]; radii: number[]; angles: number[] }>;
  cabinVisit: {
    visitId: string;
    preparingFloor: number;
    visitIndex: number;
    environmentId: string;
    hintId: string;
    hintShown: boolean;
    stock: Array<{ offerId: string; slotIndex: number; definitionId: WeaponId; instanceId: string; price: number; purchased: boolean }>;
    purchasedOfferIds: string[];
    consumablesRemaining: { ammo: number; flask: number; bandage: number; refresh: number };
    refreshUsed: boolean;
    discardedWeaponIds: string[];
    readOnly: boolean;
    nextFloorPlanId: string;
    hintText: string;
    sliceEndMessage: string | null;
    refreshIndex: number;
  } | null;
  nextFloorPlan: { id: string; floor: number; environmentId: string } | null;
  coins: number;
  transactions: Array<{
    id: string;
    kind: import('../../shared/contract').LedgerKind;
    expectedRevision: number;
    appliedRevision: number;
    requestDigest: string;
    effects: import('../../shared/contract').TransactionEffects;
    result: unknown;
  }>;
  rewardLedger: Array<{ rewardId: string; weaponRoll: number; weaponDefinitionId: WeaponId | null; weaponInstanceId: string | null; spawned: boolean }>;
  score: {
    total: number;
    saturated: boolean;
    streak: number;
    lastKillTick: number | null;
    kills: number;
    bossPoints: number;
    optionalPoints: number;
    settlementPoints: number;
    noDamageBonus: number;
    damagedThisFloor: boolean;
    activations: number;
    activationsWithHitCount: number;
    liveHitActivationIds: number[];
  };
  stats: {
    coinsCollected: number;
    capsulesCollected: number;
    kills: number;
    killedTotal: number;
    materializedTotal: number;
    rewardedEnemyIds: number[];
    lastHit: { attackName: string; enemyName: string; amount: number; label: string | null } | null;
    settlementId: string | null;
    floorCompleted: boolean;
    optionalBonusGiven: boolean;
    death: import('../../shared/contract').DeathSummary | null;
    sliceEnd: { message: string; summaryCommitted: boolean } | null;
    runId: string;
  };
  damageHistory: Array<{ time: number; attackName: string; enemyName: string; amount: number; label: string | null }>;
  idCounters: {
    nextEnemyId: number;
    nextProjectileId: number;
    nextActivationId: number;
    nextCapsuleId: number;
    nextHeartId: number;
    nextQaId: number;
    nextAttackId: number;
    spawnOrder: number;
    nextCoinId: number;
    transitionSeq: number;
    confirmationSeq: number;
    visitIndex: number;
    capsuleCapacity: number;
    heartCapacity: number;
    usedWeaponInstanceIds: string[];
  };
  pendingTransition: { id: string; from: FlowState; to: FlowState; event: string; requestedTick: number } | null;
  lootUnlockAt: number | null;
}

const FLOW: readonly FlowState[] = ['MENU', 'CABINE', 'ENTRADA', 'EXPLORACAO', 'BOSS', 'SAQUE', 'RETORNO', 'MORTE', 'FIM_FATIA'];

/** Esquema completo do payload (campos de topo = etapa3.json/persistence/allowedPayloadFields). */
function payloadSchema(cfg: GameConfig): Check {
  const run = cfg.run;
  if (!run) throw new Error('stage 3 sem etapa3.json');
  const L = run.persistence.limits;
  const R = recordSchemas(L, Object.keys(cfg.weapons), FLOW);
  const deathSummary = any;
  const schema: Record<string, Check> = {
    mode: oneOf(['run']),
    rootSeed: uint32,
    rngStates: obj({ combat: uint32, heart: uint32, weapon: uint32, bossReward: uint32 }),
    floor: oneOf([1, 2]),
    cycle: oneOf([0]),
    flowState: R.flow,
    previousState: nullable(R.flow),
    paused: bool,
    tick: nat,
    simulationTime: nonNeg,
    activeCombatTime: nat,
    player: R.player,
    weaponInstances: arrayOf(R.weapon, L.weapons),
    slots: arrayOf(nullable(R.id), cfg.survival.slotCount),
    activeSlot: nat,
    map: nullable(obj({ plan: any, attemptsTried: nat })),
    activeRoomId: R.id,
    roomStates: arrayOf(R.room, L.rooms),
    encounters: arrayOf(any, 0),
    enemies: arrayOf(R.enemy, L.enemies),
    boss: nullable(R.boss),
    projectiles: arrayOf(R.projectile, L.projectiles),
    hazards: arrayOf(any, 0),
    pickups: arrayOf(R.pickup, L.capsules + L.hearts + L.coins),
    crates: arrayOf(R.crate, 16),
    cabinVisit: nullable(R.visit),
    nextFloorPlan: nullable(obj({ id: R.id, floor: nat, environmentId: R.id })),
    coins: nat,
    transactions: arrayOf(R.transaction, L.transactions),
    rewardLedger: arrayOf(obj({ rewardId: R.id, weaponRoll: num, weaponDefinitionId: nullable(R.wid), weaponInstanceId: nullable(R.id), spawned: bool }), 16),
    score: obj({
      total: nat,
      saturated: bool,
      streak: nat,
      lastKillTick: nullable(int),
      kills: nat,
      bossPoints: nat,
      optionalPoints: nat,
      settlementPoints: nat,
      noDamageBonus: nat,
      damagedThisFloor: bool,
      activations: nat,
      activationsWithHitCount: nat,
      liveHitActivationIds: arrayOf(nat, L.projectiles),
    }),
    stats: obj({
      coinsCollected: nat,
      capsulesCollected: nat,
      kills: nat,
      killedTotal: nat,
      materializedTotal: nat,
      rewardedEnemyIds: arrayOf(nat, 1024),
      lastHit: nullable(obj({ attackName: R.txt, enemyName: R.txt, amount: num, label: nullable(R.txt) })),
      settlementId: nullable(R.id),
      floorCompleted: bool,
      optionalBonusGiven: bool,
      death: nullable(deathSummary),
      sliceEnd: nullable(obj({ message: R.txt, summaryCommitted: bool })),
      runId: R.id,
    }),
    damageHistory: arrayOf(R.damage, L.damageHistory),
    idCounters: obj({
      nextEnemyId: nat,
      nextProjectileId: nat,
      nextActivationId: nat,
      nextCapsuleId: nat,
      nextHeartId: nat,
      nextQaId: nat,
      nextAttackId: nat,
      spawnOrder: nat,
      nextCoinId: nat,
      transitionSeq: nat,
      confirmationSeq: nat,
      visitIndex: nat,
      capsuleCapacity: nat,
      heartCapacity: nat,
      usedWeaponInstanceIds: arrayOf(R.id, 4 * L.weapons),
    }),
    pendingTransition: nullable(obj({ id: R.id, from: R.flow, to: R.flow, event: str(128), requestedTick: nat })),
    lootUnlockAt: nullable(nat),
  };
  for (const k of Object.keys(schema)) if (!(run.persistence.allowedPayloadFields as string[]).includes(k)) throw new Error(`campo de topo fora da lista do JSON: ${k}`);
  return obj(schema);
}

/** Recusa envelope inválido, fora dos limites ou incoerente; nunca muda estado. */
export function validateEnvelope(cfg: GameConfig, env: RunEnvelope): RestoreResult {
  const errors: string[] = [];
  const run = cfg.run;
  if (!run) return { ok: false, errors: ['stage 3 sem etapa3.json'] };
  const P = run.persistence;
  if (!env || typeof env !== 'object' || Array.isArray(env)) return { ok: false, errors: ['envelope: objeto esperado'] };
  const e = env as unknown as Record<string, unknown>;
  for (const k of Object.keys(e)) if (!(P.allowedEnvelopeFields as string[]).includes(k)) errors.push(`envelope.${k}: campo não permitido`);
  if (env.schemaVersion !== P.schemaVersion) errors.push(`envelope.schemaVersion: incompatível (${String(env.schemaVersion)})`);
  if (env.contentVersion !== P.contentVersion) errors.push('envelope.contentVersion: incompatível');
  if (env.scoreVersion !== run.score.version) errors.push('envelope.scoreVersion: incompatível');
  str(P.limits.identifierLength)(env.runId, 'envelope.runId', errors);
  nat(env.revision, 'envelope.revision', errors);
  oneOf(['active', 'dead', 'completed-slice', 'abandoned'])(env.status, 'envelope.status', errors);
  if (env.checksum !== undefined && (typeof env.checksum !== 'string' || env.checksum !== envelopeChecksum(e))) errors.push('envelope.checksum: não confere');
  if (errors.length > 0) return { ok: false, errors };
  try {
    if (envelopeBytes(e) > P.runMaxBytes) return { ok: false, errors: [`envelope: acima de ${P.runMaxBytes} bytes`] };
  } catch (err) {
    return { ok: false, errors: [`envelope: ${(err as Error).message}`] };
  }
  payloadSchema(cfg)(env.payload, 'payload', errors);
  if (errors.length > 0) return { ok: false, errors };
  coherence(cfg, env, env.payload as unknown as PayloadShape, errors);
  return { ok: errors.length === 0, errors };
}

/** Regras semânticas: o que o esquema não vê. */
function coherence(cfg: GameConfig, env: RunEnvelope, p: PayloadShape, errors: string[]): void {
  const run = cfg.run;
  if (!run) return;
  const err = (m: string) => errors.length < 50 && errors.push(m);
  const max = cfg.player.maxHealth;
  // Estado do fluxo × status e andar (andar 2 só na prévia da cabine ou no fim da fatia).
  if (p.flowState === 'MORTE' && env.status !== 'dead' && env.status !== 'abandoned') err('status não confere com MORTE');
  if (env.status === 'dead' && p.flowState !== 'MORTE') err('status dead sem MORTE');
  if (p.floor === 2 && !(p.flowState === 'FIM_FATIA' || (p.flowState === 'CABINE' && p.cabinVisit?.readOnly && p.cabinVisit.preparingFloor === 2))) err('andar 2 fora da prévia/fim da fatia');
  if (p.floor === 2 && p.boss && !p.boss.dead) err('andar 2 com boss vivo');
  if (p.stats.runId !== env.runId) err('runId do payload ≠ envelope');
  // Jogador.
  const pl = p.player;
  if (pl.health > max || (pl.alive && pl.health <= 0) || (!pl.alive && pl.health > 0)) err('player.health incoerente');
  if (pl.flasks > cfg.player.healing.maxFlasks) err('player.flasks acima do máximo');
  if (pl.dashCharges > cfg.player.dash.maxCharges) err('player.dashCharges acima do máximo');
  if (pl.aim.sector >= cfg.aim.sectorCount || pl.move.legs >= cfg.aim.legsDirectionCount) err('player.aim/move fora do intervalo');
  // Armas: IDs únicos, munição nas capacidades, metadados da definição, espaços e chão coerentes.
  const ids = new Set<string>();
  for (const w of p.weaponInstances) {
    if (ids.has(w.instanceId)) err(`arma repetida ${w.instanceId}`);
    ids.add(w.instanceId);
    const def = cfg.weapons[w.definitionId];
    const meta = cfg.survival.weaponMeta[w.definitionId];
    if (w.magazine > def.magazineCapacity || w.reserve > def.reserveCapacity) err(`munição fora da capacidade ${w.instanceId}`);
    if (w.family !== meta.family || w.rarity !== meta.rarity || w.upgradeLevel !== meta.upgradeLevel || w.element !== def.element || w.affixes.length !== 0) err(`identidade da arma não confere ${w.instanceId}`);
    if (w.location.kind === 'slot' && p.slots[w.location.slotIndex] !== w.instanceId) err(`espaço não confere ${w.instanceId}`);
    if (w.acquisitionOrigin === 'purchased' && w.priceActuallyPaid === null) err(`compra sem preço ${w.instanceId}`);
    if (!p.idCounters.usedWeaponInstanceIds.includes(w.instanceId)) err(`ID fora dos usados ${w.instanceId}`);
  }
  let seenEmpty = false;
  p.slots.forEach((id, i) => {
    if (id === null) seenEmpty = true;
    else {
      if (seenEmpty) err('espaços ocupados não formam prefixo');
      const w = p.weaponInstances.find((k) => k.instanceId === id);
      if (!w || w.location.kind !== 'slot' || w.location.slotIndex !== i) err(`espaço ${i} referencia ${id} inválido`);
    }
  });
  if (p.slots.length !== cfg.survival.slotCount) err('número de espaços');
  if (p.slots.some((x) => x !== null) && (p.activeSlot >= p.slots.length || p.slots[p.activeSlot] === null)) err('espaço ativo vazio');
  // Mapa: igual ao regenerado pela seed (só nós/arestas/templates/transforms previstos).
  const roomIds = new Set<string>(['CABINE']);
  if (p.map) {
    const regen = generateFloorMap(cfg, p.rootSeed, { floor: 1 });
    if (!regen.ok || canonicalJson(regen.map) !== canonicalJson(p.map.plan)) err('mapa não confere com a seed');
    else for (const r of regen.map.rooms) roomIds.add(r.roomId);
    if (p.roomStates.length !== (regen.ok ? regen.map.rooms.length : -1)) err('estados de sala incompletos');
    for (const s of p.roomStates) {
      const plan = regen.ok ? regen.map.rooms.find((k) => k.roomId === s.roomId) : undefined;
      if (!plan || plan.templateId !== s.templateId || plan.transform !== s.transform || plan.objective !== s.objective) err(`sala ${s.roomId} incoerente`);
    }
  } else if (p.roomStates.length > 0 || p.flowState === 'EXPLORACAO' || p.flowState === 'BOSS' || p.flowState === 'SAQUE') err('salas/estado de mapa sem mapa');
  if (!roomIds.has(p.activeRoomId)) err('sala ativa desconhecida');
  const bounds = { w: run.generation.roomSize.widthTiles * run.generation.tileSize, h: run.generation.roomSize.heightTiles * run.generation.tileSize };
  const inside = (v: { x: number; y: number }) => v.x >= 0 && v.y >= 0 && v.x <= bounds.w && v.y <= bounds.h;
  if (!inside(pl)) err('player fora da sala');
  for (const w of p.weaponInstances) {
    if (w.location.kind === 'ground') {
      if (!roomIds.has(w.location.roomId)) err(`arma no chão de sala desconhecida ${w.instanceId}`);
      if (!inside(w.location.position)) err(`arma fora da sala ${w.instanceId}`);
    }
  }
  // Inimigos só na sala ativa; vida nas definições; pool sem colisão de índice ou ID.
  const pool = new Set<number>();
  const eids = new Set<number>();
  for (const e of p.enemies) {
    if (pool.has(e.poolIndex) || e.poolIndex >= cfg.enemy.sameTypeCap) err(`índice de pool inválido ${e.poolIndex}`);
    pool.add(e.poolIndex);
    if (eids.has(e.instanceId) || e.instanceId >= p.idCounters.nextEnemyId) err(`ID de inimigo inválido ${e.instanceId}`);
    eids.add(e.instanceId);
    const maxHp = e.kind === 'E002' ? run.enemyE002.health : cfg.enemy.maxHealth;
    if (e.roomId !== p.activeRoomId) err(`inimigo fora da sala ativa ${e.instanceId}`);
    if (e.health > e.maxHealth || (e.origin !== 'qa' && e.maxHealth !== maxHp)) err(`vida incoerente ${e.instanceId}`);
    if (!inside(e)) err(`inimigo fora da sala ${e.instanceId}`);
  }
  const ppool = new Set<number>();
  for (const q of p.projectiles) {
    if (ppool.has(q.poolIndex) || q.poolIndex >= 96) err(`índice de projétil inválido ${q.poolIndex}`);
    ppool.add(q.poolIndex);
    if (q.roomId !== p.activeRoomId || q.instanceId >= p.idCounters.nextProjectileId) err(`projétil incoerente ${q.instanceId}`);
    if (q.travelled > cfg.weapons[q.weaponId].range + 1e-6) err(`projétil além do alcance ${q.instanceId}`);
  }
  // Boss.
  if (p.boss) {
    if (p.boss.health > run.boss.health) err('boss acima da vida máxima');
    if (p.boss.dead !== (p.boss.state === 'DEAD')) err('boss morto/estado incoerente');
    if (p.boss.reinforcementsIssued > run.boss.reinforcement.lifetimeEligibleCap) err('reforços acima do limite');
    if (p.boss.batchesTriggered > run.boss.reinforcement.batches.length) err('lotes de reforço acima do previsto');
  }
  if (['BOSS', 'SAQUE'].includes(p.flowState) && !p.boss) err('BOSS/SAQUE sem boss');
  // Pickups: limites por tipo, IDs únicos por tipo, idade dentro da vida útil.
  const counts = { capsule: 0, heart: 0, coin: 0 };
  const pids = new Set<string>();
  for (const k of p.pickups) {
    counts[k.kind]++;
    if (pids.has(k.instanceId)) err(`pickup repetido ${k.instanceId}`);
    pids.add(k.instanceId);
    if (k.ageTicks >= k.lifetimeTicks) err(`pickup expirado ${k.instanceId}`);
    if (!roomIds.has(k.roomId)) err(`pickup em sala desconhecida ${k.instanceId}`);
    if (!inside(k)) err(`pickup fora da sala ${k.instanceId}`);
  }
  if (counts.capsule > run.persistence.limits.capsules || counts.heart > run.persistence.limits.hearts || counts.coin > run.persistence.limits.coins) err('pickups acima do limite');
  // Economia.
  if (p.coins > run.loot.moneyMaximum) err('moedas acima do máximo');
  const txIds = new Set<string>();
  for (const t of p.transactions) {
    if (txIds.has(t.id)) err(`transação repetida ${t.id}`);
    txIds.add(t.id);
    if (t.appliedRevision > env.revision) err(`transação de revisão futura ${t.id}`);
  }
  if (p.transactions.length > env.revision) err('ledger maior que a revisão');
  const v = p.cabinVisit;
  if (v) {
    const c = run.cabin;
    const cr = v.consumablesRemaining;
    if (cr.ammo > c.ammoPackages.quantityPerVisit || cr.flask > c.flasks.quantityPerVisit || cr.bandage > c.bandage.usesPerVisit || cr.refresh > c.refresh.usesPerVisit) err('usos da visita acima do previsto');
    if (v.stock.length > c.stockWeaponOffers) err('vitrine acima do previsto');
    if (!v.visitId.startsWith(`${env.runId}-`)) err('visita de outra tentativa');
  }
  if (p.flowState === 'CABINE' && !v) err('CABINE sem visita');
  // Pendências e relógios.
  if (p.pendingTransition && p.pendingTransition.from !== p.flowState) err('transição pendente de outro estado');
  if (p.lootUnlockAt !== null && p.flowState === 'SAQUE' && p.lootUnlockAt > p.tick + cfg.stepHz * 60) err('lootUnlockAt incoerente');
  if (Math.abs(p.simulationTime - p.tick / cfg.stepHz) > 1e-6) err('simulationTime ≠ tick');
  for (const d of p.damageHistory) if (d.time > p.simulationTime + 1e-9) err('dano no futuro');
  void vec;
}

// Persistência da tentativa — parte pura do GAMEPLAY (spec-ciclo.md, "Persistência e recuperação").
// JSON canônico, checksum FNV-1a 32, lista permitida de campos por registro, limites e validação estrita.
// O armazenamento (localStorage, staging, backup, marcador terminal, perfil) é do WEB (src/persist, T20).
//
// Listas permitidas: os nomes de etapa3.json/persistence (allowedPayloadFields, allowedPlayerFields,
// allowedWeaponFields, recordFields) mais os campos EXTRA abaixo, necessários para a continuação ser idêntica
// (relógios exatos de estado, pool, compromissos de ataque). Qualquer outro campo é recusado.
import { fnv1a32 } from './seeds';

/** JSON com chaves de objeto em ordem lexicográfica, arrays na ordem declarada, sem espaços. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('canonicalJson: número não finito');
    if (value === undefined) return 'null';
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

/** Checksum do envelope sem o próprio campo checksum: FNV-1a 32 do JSON canônico, 8 hexadecimais minúsculos. */
export function envelopeChecksum(envelope: Record<string, unknown>): string {
  const { checksum: _c, ...rest } = envelope;
  return fnv1a32(canonicalJson(rest)).toString(16).padStart(8, '0');
}

/** Bytes UTF-8 do envelope canônico (orçamento runMaxBytes inclui o checksum). */
export function envelopeBytes(envelope: Record<string, unknown>): number {
  return new TextEncoder().encode(canonicalJson(envelope)).length;
}

// ================================================================== esquema

export type Check = (v: unknown, path: string, errors: string[]) => void;

const fail = (errors: string[], path: string, msg: string): void => {
  if (errors.length < 50) errors.push(`${path}: ${msg}`);
};

export const num: Check = (v, p, e) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(e, p, 'número finito esperado');
};
export const nonNeg: Check = (v, p, e) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(e, p, 'número finito >= 0 esperado');
};
export const int: Check = (v, p, e) => {
  if (!Number.isSafeInteger(v)) fail(e, p, 'inteiro esperado');
};
export const nat: Check = (v, p, e) => {
  if (!Number.isSafeInteger(v) || (v as number) < 0) fail(e, p, 'inteiro >= 0 esperado');
};
export const uint32: Check = (v, p, e) => {
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 0xffffffff) fail(e, p, 'uint32 esperado');
};
export const bool: Check = (v, p, e) => {
  if (typeof v !== 'boolean') fail(e, p, 'booleano esperado');
};
export const str =
  (max: number): Check =>
  (v, p, e) => {
    if (typeof v !== 'string' || v.length > max) fail(e, p, `texto de até ${max} esperado`);
  };
export const oneOf =
  (values: readonly unknown[]): Check =>
  (v, p, e) => {
    if (!values.includes(v)) fail(e, p, `valor fora de ${values.join('|')}`);
  };
export const nullable =
  (c: Check): Check =>
  (v, p, e) => {
    if (v !== null) c(v, p, e);
  };
export const arrayOf =
  (c: Check, max: number): Check =>
  (v, p, e) => {
    if (!Array.isArray(v)) return fail(e, p, 'lista esperada');
    if (v.length > max) return fail(e, p, `lista acima do limite ${max}`);
    v.forEach((x, i) => c(x, `${p}[${i}]`, e));
  };
/** Objeto com exatamente os campos listados (todos obrigatórios); desconhecido = recusado. */
export const obj =
  (schema: Record<string, Check>): Check =>
  (v, p, e) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail(e, p, 'objeto esperado');
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!(k in schema)) fail(e, `${p}.${k}`, 'campo não permitido');
    for (const [k, c] of Object.entries(schema)) {
      if (!(k in o)) fail(e, `${p}.${k}`, 'campo ausente');
      else c(o[k], `${p}.${k}`, e);
    }
  };
export const vec: Check = obj({ x: num, y: num });
export const rect: Check = obj({ x: num, y: num, w: num, h: num });
/** Valor qualquer já validado em outro lugar (mapa: comparado com a regeneração pela seed). */
export const any: Check = () => {};

export interface PersistLimits {
  rooms: number;
  enemies: number;
  projectiles: number;
  capsules: number;
  coins: number;
  hearts: number;
  weapons: number;
  transactions: number;
  damageHistory: number;
  identifierLength: number;
  summaryTextLength: number;
}

/** Campos extra além de etapa3.json/persistence (proposta T19; documentados no README). */
export const EXTRA_FIELDS = {
  weapon: ['reload', 'reloadStartAt', 'reloadEndsAt'],
  enemy: ['poolIndex', 'kind', 'origin', 'emissionId', 'spawnPointId', 'stateElapsed', 'maxHealth', 'facing', 'frozen', 'spawnOrder', 'repositionSide', 'zigzagPhase', 'hasMemory', 'diveReach', 'diveEnd', 'fromWave', 'armor', 'radius'],
  boss: ['stateTick', 'phase2First', 'attackKind', 'attackTested', 'armPinPoint', 'residual', 'falseDoors', 'falseDoorsUntilTick', 'key', 'facing', 'dead', 'deathTick', 'batchesTriggered'],
  projectile: ['poolIndex', 'slot'],
  pickup: ['id', 'source', 'bornTick', 'enemyId', 'crateId'],
  crate: ['radii', 'angles'],
  room: ['timerUntil', 'materialized', 'killed', 'terminalUsed'],
  visit: ['hintText', 'sliceEndMessage', 'refreshIndex'],
} as const;

export function weaponIdCheck(ids: readonly string[]): Check {
  return oneOf(ids);
}

/** Esquemas por registro. `limits` vem de etapa3.json/persistence/limits. */
export function recordSchemas(limits: PersistLimits, weaponIds: readonly string[], flowStates: readonly string[]) {
  const id = str(limits.identifierLength);
  const txt = str(limits.summaryTextLength);
  const wid = weaponIdCheck(weaponIds);
  const location = (v: unknown, p: string, e: string[]): void => {
    if (v && typeof v === 'object' && (v as { kind?: unknown }).kind === 'slot') obj({ kind: oneOf(['slot']), slotIndex: nat })(v, p, e);
    else obj({ kind: oneOf(['ground']), position: vec, roomId: id, pickupId: id })(v, p, e);
  };
  const weapon = obj({
    instanceId: id,
    definitionId: wid,
    family: str(64),
    element: str(64),
    rarity: str(64),
    upgradeLevel: nat,
    affixes: arrayOf(any, 0),
    magazine: nat,
    reserve: nat,
    nextActivationAt: num,
    location,
    acquisitionOrigin: oneOf(['initial', 'found', 'purchased', 'qa']),
    priceActuallyPaid: nullable(nat),
    paidUpgradeCost: nat,
    reload: oneOf(['none', 'waiting-cadence', 'reloading']),
    reloadStartAt: num,
    reloadEndsAt: num,
  });
  const player = obj({
    x: num,
    y: num,
    health: num,
    shield: nonNeg,
    aim: obj({ angleDeg: num, sector: nat }),
    move: obj({ legs: nat, moving: bool }),
    dashCharges: nat,
    dashRechargeAt: num,
    dash: obj({ active: bool, start: nullable(num), from: vec, to: vec }),
    protectionUntil: nullable(num),
    healing: obj({ active: bool, start: num }),
    flasks: nat,
    alive: bool,
  });
  const enemyState = oneOf(['SPAWN_WARNING', 'IDLE', 'CHASE', 'TELEGRAPH', 'ATTACK', 'RECOVERY', 'REPOSITION', 'APPROACH', 'DIVE', 'LANDED']);
  const enemy = obj({
    instanceId: nat,
    definitionId: oneOf(['E001', 'E002']),
    roomId: id,
    x: num,
    y: num,
    health: num,
    state: enemyState,
    stateEnteredAt: num,
    lastSeenPosition: vec,
    lastSeenAt: num,
    committedOrigin: vec,
    committedTarget: vec,
    committedDirection: vec,
    attackId: nat,
    attackHitPlayer: bool,
    alive: bool,
    eligible: bool,
    poolIndex: nat,
    kind: oneOf(['E001', 'E002']),
    origin: oneOf(['wave', 'encounter', 'boss', 'qa']),
    emissionId: nullable(id),
    spawnPointId: nullable(id),
    stateElapsed: nonNeg,
    maxHealth: num,
    facing: nat,
    frozen: bool,
    spawnOrder: nat,
    repositionSide: oneOf([1, -1]),
    zigzagPhase: num,
    hasMemory: bool,
    diveReach: vec,
    diveEnd: vec,
    fromWave: bool,
    armor: nonNeg,
    radius: nonNeg,
  });
  const emission = obj({ id, enemy: oneOf(['E001', 'E002']), pocketStart: nat });
  const pendingEmission = obj({ emission, retryAt: int, instanceId: nullable(nat) });
  const bossState = oneOf(['INTRO', 'APPROACH', 'PREPARE_A', 'SWING_A', 'ARM_PINNED', 'FOLLOW_THROUGH', 'PREPARE_B', 'THROW_B', 'RECOVERY', 'WAIT', 'PHASE_TRANSITION', 'DEAD']);
  const boss = obj({
    instanceId: id,
    x: num,
    y: num,
    health: num,
    state: bossState,
    stateEnteredAt: num,
    phase: oneOf([1, 2]),
    pendingPhase: bool,
    lastAttack: nullable(oneOf(['A', 'B'])),
    patternIndex: nat,
    committedOrigin: vec,
    committedTarget: vec,
    committedDirection: vec,
    attackId: nat,
    hitIds: arrayOf(nat, 4096),
    reinforcementsIssued: nat,
    reinforcementsPending: arrayOf(obj({ kind: oneOf(['E001', 'E002']), emission: pendingEmission }), 64),
    rewardCommitted: bool,
    defeatedForStats: bool,
    stateTick: int,
    phase2First: oneOf(['A', 'B']),
    attackKind: nullable(oneOf(['A', 'B'])),
    attackTested: bool,
    armPinPoint: nullable(vec),
    residual: nullable(obj({ attackId: nat, origin: vec, dir: vec, startTick: int, endTick: int })),
    falseDoors: arrayOf(obj({ id, rect }), 8),
    falseDoorsUntilTick: int,
    key: nullable(obj({ id: nat, attackId: nat, x: num, y: num, dir: vec, traveled: nonNeg })),
    facing: nat,
    dead: bool,
    deathTick: int,
    batchesTriggered: nat,
  });
  const projectile = obj({
    instanceId: nat,
    roomId: id,
    ownerId: nat,
    ownerTeam: oneOf(['player']),
    activationId: nat,
    weaponId: wid,
    x: num,
    y: num,
    angleDegrees: num,
    critical: bool,
    travelled: nonNeg,
    hitTargetIds: arrayOf(int, 16),
    alive: oneOf([true]),
    poolIndex: nat,
    slot: nat,
  });
  const pickup = obj({
    instanceId: id,
    roomId: id,
    kind: oneOf(['capsule', 'heart', 'coin']),
    sourceId: id,
    x: num,
    y: num,
    value: num,
    ageTicks: nat,
    lifetimeTicks: nat,
    eligibleFromTick: int,
    id: nat,
    source: oneOf(['enemy', 'crate', 'qa', 'boss', '']),
    bornTick: int,
    enemyId: nullable(nat),
    crateId: nullable(id),
  });
  const crate = obj({
    instanceId: id,
    roomId: id,
    x: num,
    y: num,
    capsules: nat,
    unlocked: bool,
    opened: bool,
    spawnedCapsuleIds: arrayOf(nat, 64),
    radii: arrayOf(nonNeg, 8),
    angles: arrayOf(num, 32),
  });
  const room = obj({
    roomId: id,
    templateId: id,
    transform: oneOf(['identity', 'mirror-y']),
    visited: bool,
    objective: id,
    objectiveComplete: bool,
    waveIndex: int,
    waveStatus: oneOf(['none', 'idle', 'entry-delay', 'active', 'between-waves', 'cleared']),
    emissions: arrayOf(pendingEmission, 64),
    doorsLocked: bool,
    wireStates: obj({ enterTick: int, tested: arrayOf(int, 16) }),
    weaponContainerOpened: bool,
    timerUntil: int,
    materialized: nat,
    killed: nat,
    terminalUsed: bool,
  });
  const offer = obj({ offerId: id, slotIndex: nat, definitionId: wid, instanceId: id, price: nat, purchased: bool });
  const visit = obj({
    visitId: id,
    preparingFloor: nat,
    visitIndex: nat,
    environmentId: id,
    hintId: id,
    hintShown: bool,
    stock: arrayOf(offer, 8),
    purchasedOfferIds: arrayOf(id, 16),
    consumablesRemaining: obj({ ammo: nat, flask: nat, bandage: nat, refresh: nat }),
    refreshUsed: bool,
    discardedWeaponIds: arrayOf(id, limits.weapons),
    readOnly: bool,
    nextFloorPlanId: id,
    hintText: txt,
    sliceEndMessage: nullable(txt),
    refreshIndex: nat,
  });
  const ledgerKinds = ['buy-weapon', 'sell-weapon', 'buy-ammo', 'buy-flask', 'bandage', 'refresh', 'pickup-discard', 'return-settlement', 'reward', 'finish-slice'];
  const effects = obj({
    coinsDelta: int,
    coinsAfter: nat,
    createdInstanceIds: arrayOf(id, 8),
    removedInstanceIds: arrayOf(id, 8),
    discardedInstanceIds: arrayOf(id, 8),
    equippedSlot: nullable(nat),
    charges: nat,
    flasks: nat,
    health: num,
    offerIds: arrayOf(id, 8),
  });
  const transaction = obj({
    id,
    kind: oneOf(ledgerKinds),
    expectedRevision: nat,
    appliedRevision: nat,
    requestDigest: str(8),
    effects,
    result: any,
  });
  const damage = obj({ time: num, attackName: txt, enemyName: txt, amount: num, label: nullable(txt) });
  const flow = oneOf(flowStates);
  return { weapon, player, enemy, boss, projectile, pickup, crate, room, visit, transaction, damage, flow, id, txt, emission, pendingEmission, wid };
}

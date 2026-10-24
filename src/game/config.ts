// Normaliza src/data/etapa1.json (base), src/data/etapa2.json (sobrevivência) e src/data/etapa3.json (ciclo) em tipos explícitos.
// Nenhuma constante de balanceamento vive no código: todo número abaixo vem dos JSONs
// (design/etapa1/spec-combate.md e design/etapa2/spec-sobrevivencia.md, "Composição e escopo").
import raw from '../data/etapa1.json';
import raw2 from '../data/etapa2.json';
import raw3 from '../data/etapa3.json';
import canos from '../../assets/etapa2/medidas-canos.json';
import type { Vec2, WeaponAreaKind, WeaponDamageMeaning, WeaponId } from '../shared/contract';

export type SolidTag =
  | 'structural_wall'
  | 'locked_door'
  | 'arena_boundary'
  | 'void'
  | 'phaseable'
  | 'enemy_body'
  | 'player_body'
  /** Etapa 3: coluna baixa, estrutural para corpo, dash, tiro e visão (spec-ciclo.md). */
  | 'column'
  /** Etapa 3: porta falsa de B001; bloqueia só tiro aliado e visão. */
  | 'false_door';

export type WeaponKind = 'single' | 'pierce' | 'fan';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  element: string;
  damagePerActivation: number;
  intervalSeconds: number;
  ammoCost: number;
  magazineCapacity: number;
  reserveCapacity: number;
  initialMagazine: number;
  initialReserve: number;
  reloadSeconds: number;
  range: number;
  projectileSpeed: number;
  projectileRadius: number;
  kind: WeaponKind;
  projectileCount: number;
  maxDistinctTargetsPerProjectile: number;
  /** Dano de cada projétil antes de modificadores (W001: total; W002: primeiro alvo; W003: pellet). */
  damagePerProjectile: number;
  secondTargetDamageMultiplier: number;
  angleOffsetsDeg: number[];
}

export interface TileRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WaveDef {
  id: number;
  enemyId: string;
  spawnPointOrder: string[];
}

/** Metadados de instância vindos de etapa2.json/weaponDefinitions (fixture: comum, aprimoramento 0, sem afixos). */
export interface WeaponMeta {
  family: string;
  rarity: string;
  upgradeLevel: number;
  affixes: readonly unknown[];
}

export interface LoadoutEntry {
  instanceId: string;
  definitionId: WeaponId;
  slotIndex: number;
  magazine: number;
  reserve: number;
}

export interface GroundWeaponFixture {
  pickupId: string;
  instanceId: string;
  definitionId: WeaponId;
  magazine: number;
  reserve: number;
  /** Mundo (tiles × 32 aplicado uma vez). */
  position: Vec2;
}

export interface CrateFixture {
  instanceId: string;
  position: Vec2;
}

/**
 * D-019 (proposta D-014 adotada pelo gerente): mira a partir do ombro lógico e emissão no cano medido.
 * muzzleFromFeet[arma][setor] = bocaArma(disparo/f00) − pivô; null = anchor ausente (tiro rejeitado).
 */
export interface ShotOriginConfig {
  shoulderOffset: Vec2;
  footPivot: Vec2;
  muzzleFromFeet: Record<WeaponId, ReadonlyArray<Vec2 | null>>;
}

/** Regras da Etapa 2. Na fixture de regressão da Etapa 1 só mudam loadout, fixtures da arena, corações e origem do tiro. */
export interface SurvivalConfig {
  slotCount: number;
  /** Loadout desta configuração (normal ou laboratório), já escolhido antes do reinício. */
  loadout: LoadoutEntry[];
  labLoadout: boolean;
  initialActiveSlot: number;
  defaultNextActivationAt: number;
  allowedRarities: readonly string[];
  upgradeMinimum: number;
  upgradeMaximum: number;
  weaponMeta: Record<WeaponId, WeaponMeta>;
  interaction: { radius: number; confirmHoldSeconds: number };
  comparison: { area: Record<WeaponId, WeaponAreaKind>; damageMeaning: Record<WeaponId, WeaponDamageMeaning> };
  supplies: { capsulesPerCrate: number; scatterRadius: number; scatterAnglesDegrees: number[] };
  capsules: { pickupRadius: number; lifetimeSeconds: number; poolInitialCapacity: number; poolGrowthFactor: number; warningSeconds: number };
  hearts: {
    health: number;
    /** 0 na fixture da Etapa 1. */
    dropChance: number;
    /** Classe que rola coração ('' se o inimigo base não é da classe do JSON). */
    enemyClass: string;
    pickupRadius: number;
    lifetimeSeconds: number;
    warningSeconds: number;
  };
  groundWeapons: GroundWeaponFixture[];
  crates: CrateFixture[];
  /** null = fixture da Etapa 1: mira nos pés e cano em pés + mira × fallbackMuzzle. */
  shotOrigin: ShotOriginConfig | null;
}

/** Dados da Etapa 3 (etapa3.json sem a proveniência). Coordenadas de geração/boss/recursos em tiles de 32. */
export type RunData = Omit<typeof raw3, 'provenance'>;

export interface GameConfig {
  /** 1 = fixture de regressão da Etapa 1 (laboratório de três armas, origem antiga do tiro); 2 = sobrevivência; 3 = ciclo. */
  stage: 1 | 2 | 3;
  seed: number;
  stepHz: number;
  display: { logicalWidth: number; logicalHeight: number };
  aim: { sectorCount: number; hysteresisDegrees: number; deadZoneRadius: number; initialAngleDegrees: number; legsDirectionCount: number };
  player: {
    maxHealth: number;
    initialHealth: number;
    moveSpeed: number;
    radius: number;
    initialWeapons: WeaponId[];
    initialActiveWeapon: WeaponId;
    postDamageProtectionSeconds: number;
    dash: {
      maxCharges: number;
      initialCharges: number;
      rechargeSeconds: number;
      distance: number;
      durationSeconds: number;
      invulnerabilitySeconds: number;
    };
    pickupRadius: number;
    healing: {
      initialFlasks: number;
      maxFlasks: number;
      healthPerFlask: number;
      useSeconds: number;
      movementMultiplier: number;
    };
  };
  combat: {
    playerCriticalChance: number;
    criticalMultiplier: number;
    instancePower: number;
    physicalVsPhysicalMultiplier: number;
    phaseVulnerability: number;
    muzzleForwardOffset: number;
    movementSolidTags: ReadonlySet<SolidTag>;
    dashHardBlockTags: ReadonlySet<SolidTag>;
    dashPassThroughTags: ReadonlySet<SolidTag>;
    projectileBlockTags: ReadonlySet<SolidTag>;
    sightBlockTags: ReadonlySet<SolidTag>;
    pickupBlockTags: ReadonlySet<SolidTag>;
    clearanceEpsilon: number;
  };
  weapons: Record<WeaponId, WeaponDef>;
  enemy: {
    id: string;
    name: string;
    maxHealth: number;
    damage: number;
    moveSpeed: number;
    armor: number;
    radius: number;
    perceptionRadius: number;
    lastSeenMemorySeconds: number;
    zigzagAmplitude: number;
    zigzagPeriodSeconds: number;
    spawnWarningSeconds: number;
    attack: {
      triggerDistance: number;
      telegraphSeconds: number;
      activeSeconds: number;
      centerOffset: number;
      radius: number;
      recoverySeconds: number;
      additionalIntervalSeconds: number;
    };
    sameTypeCap: number;
  };
  ammunition: {
    chargesPerCapsule: number;
    lifetimeActiveCombatSeconds: number;
  };
  survival: SurvivalConfig;
  /** Somente stage 3: fluxo, mapa procedural, E002, B001, moedas e pontuação. */
  run: RunData | null;
  arena: {
    tileSize: number;
    widthTiles: number;
    heightTiles: number;
    structuralWalls: TileRect[];
    phaseableObjects: TileRect[];
    voids: TileRect[];
    playerSpawn: { x: number; y: number };
    enemySpawnPoints: Array<{ id: string; x: number; y: number }>;
    waves: {
      initialDelaySeconds: number;
      interWaveDelaySeconds: number;
      maxAlive: number;
      minimumPlayerSpawnDistance: number;
      minimumEnemySpawnDistance: number;
      blockedSpawnRetrySeconds: number;
      definitions: WaveDef[];
    };
  };
}

export type RawConfig = typeof raw;

interface RawWeapon {
  name: string;
  element: string;
  damagePerActivation: number;
  intervalSeconds: number;
  ammoCost: number;
  magazineCapacity: number;
  reserveCapacity: number;
  initialMagazine: number;
  initialReserve: number;
  reloadSeconds: number;
  range: number;
  projectileSpeed: number;
  projectileRadius: number;
  signature: {
    kind: string;
    projectileCount: number;
    maxDistinctTargetsPerProjectile: number;
    damagePerProjectile?: number;
    secondTargetDamageMultiplier?: number;
    projectileAngleOffsetsDegrees?: number[];
  };
}

const WEAPON_IDS: readonly WeaponId[] = ['W001', 'W002', 'W003'];

function isWeaponId(value: string): value is WeaponId {
  return (WEAPON_IDS as readonly string[]).includes(value);
}

/** Coluna conta onde a parede estrutural conta; porta falsa (Etapa 3) só em tiro aliado e visão. */
function tags(list: readonly string[], falseDoor = false): ReadonlySet<SolidTag> {
  const out = new Set(list as SolidTag[]);
  if (out.has('structural_wall')) out.add('column');
  if (falseDoor) out.add('false_door');
  return out;
}

function weapon(id: WeaponId, w: RawWeapon): WeaponDef {
  const kind = w.signature.kind;
  if (kind !== 'single' && kind !== 'pierce' && kind !== 'fan') {
    throw new Error(`etapa1.json: assinatura desconhecida em ${id}: ${kind}`);
  }
  const offsets = w.signature.projectileAngleOffsetsDegrees ?? [0];
  if (offsets.length !== w.signature.projectileCount) {
    throw new Error(`etapa1.json: ${id} tem ${w.signature.projectileCount} projéteis e ${offsets.length} offsets`);
  }
  return {
    id,
    name: w.name,
    element: w.element,
    damagePerActivation: w.damagePerActivation,
    intervalSeconds: w.intervalSeconds,
    ammoCost: w.ammoCost,
    magazineCapacity: w.magazineCapacity,
    reserveCapacity: w.reserveCapacity,
    initialMagazine: w.initialMagazine,
    initialReserve: w.initialReserve,
    reloadSeconds: w.reloadSeconds,
    range: w.range,
    projectileSpeed: w.projectileSpeed,
    projectileRadius: w.projectileRadius,
    kind,
    projectileCount: w.signature.projectileCount,
    maxDistinctTargetsPerProjectile: w.signature.maxDistinctTargetsPerProjectile,
    damagePerProjectile: w.signature.damagePerProjectile ?? w.damagePerActivation,
    secondTargetDamageMultiplier: w.signature.secondTargetDamageMultiplier ?? 1,
    angleOffsetsDeg: [...offsets],
  };
}

export type RawSurvivalConfig = typeof raw2;

export interface LoadConfigOptions {
  /**
   * Padrão 1, para compatibilidade com quem já chamava loadConfig() (testes do WEB e da Etapa 1).
   * O jogo (startGame) usa 2.
   */
  stage?: 1 | 2 | 3;
  /** Somente Etapa 2: loadout de laboratório (três armas). Padrão: inventory.labLoadout do JSON (false). */
  labLoadout?: boolean;
}

/** Classe de E001 (CONC inimigos/fraco/e001.md, citado na proveniência de etapa1.json) e E002 (etapa3.json). */
export const ENEMY_CLASS: Readonly<Record<string, string>> = { E001: 'fraco', E002: 'fraco' };

function runData(): RunData {
  const { provenance: _p, ...rest } = raw3;
  return rest;
}

export function loadConfig(options: LoadConfigOptions = {}): GameConfig {
  const src = raw;
  const stage = options.stage ?? 1;
  const p = src.player;
  const c = src.combat;
  const initialWeapons = (p.labLoadout ? p.initialWeapons : p.normalInitialWeapons).filter(isWeaponId);
  if (!isWeaponId(p.initialActiveWeapon)) throw new Error('etapa1.json: initialActiveWeapon inválida');
  const e = src.enemy;
  const a = src.arena;
  const weapons: Record<WeaponId, WeaponDef> = {
    W001: weapon('W001', src.weapons.W001),
    W002: weapon('W002', src.weapons.W002),
    W003: weapon('W003', src.weapons.W003),
  };
  return {
    stage,
    seed: src.simulation.seed,
    stepHz: src.simulation.stepHz,
    display: { ...src.display },
    aim: {
      sectorCount: src.aim.sectorCount,
      hysteresisDegrees: src.aim.hysteresisDegrees,
      deadZoneRadius: src.aim.deadZoneRadius,
      initialAngleDegrees: src.aim.initialAngleDegrees,
      legsDirectionCount: src.aim.legsDirectionCount,
    },
    player: {
      maxHealth: p.maxHealth,
      initialHealth: p.initialHealth,
      moveSpeed: p.moveSpeed,
      radius: p.collider.radius,
      initialWeapons,
      initialActiveWeapon: p.initialActiveWeapon,
      postDamageProtectionSeconds: p.postDamageProtectionSeconds,
      dash: {
        maxCharges: p.dash.maxCharges,
        initialCharges: p.dash.initialCharges,
        rechargeSeconds: p.dash.rechargeSeconds,
        distance: p.dash.distance,
        durationSeconds: p.dash.durationSeconds,
        invulnerabilitySeconds: p.dash.invulnerabilitySeconds,
      },
      pickupRadius: p.pickup.radius,
      healing: {
        initialFlasks: p.healing.initialFlasks,
        maxFlasks: p.healing.maxFlasks,
        healthPerFlask: p.healing.healthPerFlask,
        useSeconds: p.healing.useSeconds,
        movementMultiplier: p.healing.movementMultiplier,
      },
    },
    combat: {
      playerCriticalChance: c.playerCriticalChance,
      criticalMultiplier: c.criticalMultiplier,
      instancePower: c.instancePower,
      physicalVsPhysicalMultiplier: c.physicalVsPhysicalMultiplier,
      phaseVulnerability: c.phaseVulnerability,
      muzzleForwardOffset: c.fallbackMuzzle.forwardOffset,
      movementSolidTags: tags(c.collision.movementSolidTags),
      dashHardBlockTags: tags(c.collision.dashHardBlockTags),
      dashPassThroughTags: tags(c.collision.dashPassThroughTags),
      projectileBlockTags: tags(c.collision.projectileBlockTags, stage === 3),
      sightBlockTags: tags(c.collision.sightBlockTags, stage === 3),
      pickupBlockTags: tags(c.collision.pickupBlockTags),
      clearanceEpsilon: c.collision.clearanceEpsilon,
    },
    weapons,
    survival: survival(raw2, stage, options.labLoadout, initialWeapons, p.initialActiveWeapon, weapons, a.tileSize, ENEMY_CLASS[e.id] ?? ''),
    run: stage === 3 ? runData() : null,
    enemy: {
      id: e.id,
      name: e.name,
      maxHealth: e.maxHealth,
      damage: e.damage,
      moveSpeed: e.moveSpeed,
      armor: e.armor,
      radius: e.collider.radius,
      perceptionRadius: e.perceptionRadius,
      lastSeenMemorySeconds: e.lastSeenMemorySeconds,
      zigzagAmplitude: e.zigzagAmplitude,
      zigzagPeriodSeconds: e.zigzagPeriodSeconds,
      spawnWarningSeconds: e.spawnWarningSeconds,
      attack: {
        triggerDistance: e.attack.triggerDistance,
        telegraphSeconds: e.attack.telegraphSeconds,
        activeSeconds: e.attack.activeSeconds,
        centerOffset: e.attack.centerOffset,
        radius: e.attack.radius,
        recoverySeconds: e.attack.recoverySeconds,
        additionalIntervalSeconds: e.attack.additionalIntervalSeconds,
      },
      sameTypeCap: e.sameTypeCap,
    },
    ammunition: {
      chargesPerCapsule: src.ammunition.chargesPerCapsule,
      lifetimeActiveCombatSeconds: src.ammunition.lifetimeActiveCombatSeconds,
    },
    arena: {
      tileSize: a.tileSize,
      widthTiles: a.widthTiles,
      heightTiles: a.heightTiles,
      structuralWalls: a.structuralWalls.map((r) => ({ ...r })),
      phaseableObjects: a.phaseableObjects.map((r) => ({ ...r })),
      voids: a.voids.map((r) => ({ ...r })),
      playerSpawn: { ...a.playerSpawn },
      enemySpawnPoints: a.enemySpawnPoints.map((s) => ({ ...s })),
      waves: {
        initialDelaySeconds: a.waves.initialDelaySeconds,
        interWaveDelaySeconds: a.waves.interWaveDelaySeconds,
        maxAlive: a.waves.maxAlive,
        minimumPlayerSpawnDistance: a.waves.minimumPlayerSpawnDistance,
        minimumEnemySpawnDistance: a.waves.minimumEnemySpawnDistance,
        blockedSpawnRetrySeconds: a.waves.blockedSpawnRetrySeconds,
        definitions: a.waves.definitions.map((w) => ({ id: w.id, enemyId: w.enemyId, spawnPointOrder: [...w.spawnPointOrder] })),
      },
    },
  };
}

function definitionId(value: string, where: string): WeaponId {
  if (!isWeaponId(value)) throw new Error(`etapa2.json: definição de arma desconhecida em ${where}: ${value}`);
  return value;
}

interface RawMuzzleRecord {
  direction: number;
  poses: Record<string, Array<{ muzzleFromFeet?: { x: number; y: number } }>>;
}

interface RawMuzzleData {
  footPivot: { x: number; y: number };
  logicalShoulder: { fromFeet: { x: number; y: number } };
  byWeapon: Record<string, RawMuzzleRecord[]>;
}

function shotOrigin(s: RawSurvivalConfig['shotOrigin'], data: RawMuzzleData, sectorCount: number): ShotOriginConfig {
  if (data.footPivot.x !== s.footPivot.x || data.footPivot.y !== s.footPivot.y) {
    throw new Error('medidas-canos.json: pivô diferente de etapa2.json/shotOrigin/footPivot');
  }
  const sh = data.logicalShoulder.fromFeet;
  if (sh.x !== s.shoulderOffsetFromFeet.x || sh.y !== s.shoulderOffsetFromFeet.y) {
    throw new Error('medidas-canos.json: ombro diferente de etapa2.json/shotOrigin/shoulderOffsetFromFeet');
  }
  const muzzle = (id: WeaponId): Array<Vec2 | null> => {
    const list = data.byWeapon[id.toLowerCase()] ?? [];
    const out: Array<Vec2 | null> = [];
    for (let sector = 0; sector < sectorCount; sector++) {
      const record = list.find((r) => r.direction === sector);
      const m = record?.poses[s.emissionPose.state]?.[s.emissionPose.frameIndex]?.muzzleFromFeet;
      // Ausência de anchor fica explícita (null): o emissor rejeita o tiro, sem fallback silencioso.
      out.push(m && Number.isFinite(m.x) && Number.isFinite(m.y) ? { x: m.x, y: m.y } : null);
    }
    return out;
  };
  return {
    shoulderOffset: { x: s.shoulderOffsetFromFeet.x, y: s.shoulderOffsetFromFeet.y },
    footPivot: { x: s.footPivot.x, y: s.footPivot.y },
    muzzleFromFeet: { W001: muzzle('W001'), W002: muzzle('W002'), W003: muzzle('W003') },
  };
}

function survival(
  s: RawSurvivalConfig,
  stage: 1 | 2 | 3,
  labOption: boolean | undefined,
  stage1Weapons: WeaponId[],
  stage1Active: WeaponId,
  defs: Record<WeaponId, WeaponDef>,
  tileSize: number,
  enemyClass: string,
): SurvivalConfig {
  const inv = s.inventory;
  const entry = (e: { instanceId: string; definitionId: string; slotIndex: number; magazine: number; reserve: number }): LoadoutEntry => ({
    instanceId: e.instanceId,
    definitionId: definitionId(e.definitionId, `loadout ${e.instanceId}`),
    slotIndex: e.slotIndex,
    magazine: e.magazine,
    reserve: e.reserve,
  });
  const labLoadout = stage === 1 ? true : (labOption ?? inv.labLoadout);
  // Etapa 3: o mapa procedural fornece caixas e armas; o laboratório da Etapa 2 não entra.
  const fixtures = stage === 2;
  const loadout =
    stage === 1
      ? // Fixture da Etapa 1: as armas de player.initialWeapons com a munição inicial da ficha.
        stage1Weapons.map((id, slotIndex) => ({
          instanceId: `lab-${id.toLowerCase()}`,
          definitionId: id,
          slotIndex,
          magazine: defs[id].initialMagazine,
          reserve: defs[id].initialReserve,
        }))
      : (labLoadout ? inv.laboratoryLoadout : inv.normalLoadout).map(entry);
  const meta = (id: WeaponId): WeaponMeta => {
    const d = s.weaponDefinitions[id];
    return { family: d.family, rarity: d.rarity, upgradeLevel: d.upgradeLevel, affixes: [...d.affixes] };
  };
  const world = (t: { x: number; y: number }): Vec2 => ({ x: t.x * tileSize, y: t.y * tileSize });
  return {
    slotCount: inv.slotCount,
    loadout,
    labLoadout,
    initialActiveSlot: stage === 1 ? Math.max(0, stage1Weapons.indexOf(stage1Active)) : inv.initialActiveSlot,
    defaultNextActivationAt: s.weaponInstance.defaultNextActivationAt,
    allowedRarities: [...s.weaponInstance.allowedRarities],
    upgradeMinimum: s.weaponInstance.upgradeMinimum,
    upgradeMaximum: s.weaponInstance.upgradeMaximum,
    weaponMeta: { W001: meta('W001'), W002: meta('W002'), W003: meta('W003') },
    interaction: { radius: s.interaction.radius, confirmHoldSeconds: s.interaction.confirmHoldSeconds },
    comparison: {
      area: s.comparison.areaSources as Record<WeaponId, WeaponAreaKind>,
      damageMeaning: s.comparison.damageMeaning as Record<WeaponId, WeaponDamageMeaning>,
    },
    supplies: {
      capsulesPerCrate: s.supplies.capsulesPerCrate,
      scatterRadius: s.supplies.scatterRadius,
      scatterAnglesDegrees: [...s.supplies.scatterAnglesDegrees],
    },
    capsules: {
      pickupRadius: s.capsules.pickupRadius,
      lifetimeSeconds: s.capsules.lifetimeActiveCombatSeconds,
      poolInitialCapacity: s.capsules.pool.initialCapacity,
      poolGrowthFactor: s.capsules.pool.growthFactor,
      warningSeconds: s.capsules.groundVisualWarningSeconds,
    },
    hearts: {
      health: s.hearts.health,
      dropChance: stage === 1 ? 0 : s.hearts.weakEnemyDropChance,
      enemyClass: enemyClass === s.hearts.enemyClass ? enemyClass : '',
      pickupRadius: s.hearts.pickupRadius,
      lifetimeSeconds: s.hearts.lifetimeActiveCombatSeconds,
      warningSeconds: s.hearts.groundVisualWarningSeconds,
    },
    groundWeapons:
      !fixtures
        ? []
        : s.arena.groundWeapons.map((g) => ({
            pickupId: g.pickupId,
            instanceId: g.instanceId,
            definitionId: definitionId(g.definitionId, g.pickupId),
            magazine: g.magazine,
            reserve: g.reserve,
            position: world(g.position),
          })),
    crates: !fixtures ? [] : s.arena.supplyCrates.filter((c) => !c.opened).map((c) => ({ instanceId: c.instanceId, position: world(c.position) })),
    shotOrigin: stage === 1 ? null : shotOrigin(s.shotOrigin, canos as unknown as RawMuzzleData, raw.aim.sectorCount),
  };
}

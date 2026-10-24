// Normaliza src/data/etapa1.json em tipos explícitos. Nenhuma constante de balanceamento vive no código:
// todo número abaixo vem do JSON (fonte única definida em design/etapa1/spec-combate.md).
import raw from '../data/etapa1.json';
import type { WeaponId } from '../shared/contract';

export type SolidTag =
  | 'structural_wall'
  | 'locked_door'
  | 'arena_boundary'
  | 'void'
  | 'phaseable'
  | 'enemy_body'
  | 'player_body';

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

export interface GameConfig {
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

function tags(list: readonly string[]): ReadonlySet<SolidTag> {
  return new Set(list as SolidTag[]);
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

export function loadConfig(src: RawConfig = raw): GameConfig {
  const p = src.player;
  const c = src.combat;
  const initialWeapons = (p.labLoadout ? p.initialWeapons : p.normalInitialWeapons).filter(isWeaponId);
  if (!isWeaponId(p.initialActiveWeapon)) throw new Error('etapa1.json: initialActiveWeapon inválida');
  const e = src.enemy;
  const a = src.arena;
  return {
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
      projectileBlockTags: tags(c.collision.projectileBlockTags),
      sightBlockTags: tags(c.collision.sightBlockTags),
      pickupBlockTags: tags(c.collision.pickupBlockTags),
      clearanceEpsilon: c.collision.clearanceEpsilon,
    },
    weapons: {
      W001: weapon('W001', src.weapons.W001),
      W002: weapon('W002', src.weapons.W002),
      W003: weapon('W003', src.weapons.W003),
    },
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

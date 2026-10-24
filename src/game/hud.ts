// Projeção do estado completo no retrato do HUD (design/ui/etapa1-hud.md §9.1 e etapa2-inventario.md §11). Pura, sem Phaser.
import {
  CONTRACT_VERSION,
  WORLD_TO_SCREEN_OFFSET,
  type BindingAction,
  type FireBlockedReason,
  type GameSnapshot,
  type GroundWeaponView,
  type HudArenaPhase,
  type HudInteraction,
  type HudCabin,
  type HudRun,
  type HudWeapon,
  type InteractionBlockedReason,
  type HudSettings,
  type HudSnapshot,
  type Rect,
  type Vec2,
  type WavePhase,
  type WeaponId,
  type WeaponStats,
  type WeaponView,
} from '../shared/contract';
import type { GameConfig } from './config';

/** Nomes curtos dos cartões de arma (proposta de etapa1-hud.md §4.3). */
export const WEAPON_SHORT_NAMES: Record<WeaponId, string> = {
  W001: 'PISTOLA',
  W002: 'REVÓLVER',
  W003: 'ESCOPETA',
};

/** Rótulos das ligações padrão (etapa1-hud.md §5). Remapeamento fica fora da Etapa 1. */
export const DEFAULT_BINDINGS: Record<BindingAction, string> = {
  move: 'WASD',
  aim: 'Mouse',
  fire: 'Botão esq.',
  reload: 'R',
  weapon1: '1',
  weapon2: '2',
  weapon3: '3',
  cycleWeapon: 'Rolagem',
  dash: '␣',
  heal: 'Q',
  pause: 'Esc',
  interact: 'E',
};

export const DEFAULT_SETTINGS: HudSettings = { volume: 100, reduceShake: false, reduceFlashes: false };

/** Caixas de sprite pelo pivô dos pés (design/arte/guia-v0.md, Pivôs). */
const P07_BOX = { w: 48, h: 64, pivotX: 24, pivotY: 58 };
const E001_BOX = { w: 32, h: 32, pivotX: 16, pivotY: 23 };
/** Pickups do atlas loot (assets/etapa2/manifesto.json): 40 × 40, pivô (20, 32). */
const LOOT_BOX = { w: 40, h: 40, pivotX: 20, pivotY: 32 };

const ARENA_PHASE: Record<WavePhase, HudArenaPhase> = {
  'initial-delay': 'PRE_WAVE',
  active: 'WAVE',
  'inter-wave': 'BETWEEN_WAVES',
  loot: 'LOOT',
  stopped: 'WAVE',
  disabled: 'PRE_WAVE',
};

export function worldToScreen(p: Vec2): Vec2 {
  return { x: p.x + WORLD_TO_SCREEN_OFFSET.x, y: p.y + WORLD_TO_SCREEN_OFFSET.y };
}

export function screenToWorld(p: Vec2): Vec2 {
  return { x: p.x - WORLD_TO_SCREEN_OFFSET.x, y: p.y - WORLD_TO_SCREEN_OFFSET.y };
}

function spriteBox(feet: Vec2, box: typeof P07_BOX): Rect {
  const s = worldToScreen(feet);
  return { x: s.x - box.pivotX, y: s.y - box.pivotY, w: box.w, h: box.h };
}

export interface HudContext {
  cfg: GameConfig;
  /** Cursor em mundo usado pela simulação. */
  aimWorld: Vec2;
  /** Ponteiro real em tela lógica, se houver (senão deriva de aimWorld). */
  pointerScreen: Vec2 | null;
  settings: HudSettings;
}

/** Números da definição para o painel (sem DPS único). */
export function weaponStats(cfg: GameConfig, id: WeaponId): WeaponStats {
  const def = cfg.weapons[id];
  const offsets = def.angleOffsetsDeg;
  return {
    damagePerActivation: def.damagePerActivation,
    damageMeaning: cfg.survival.comparison.damageMeaning[id],
    intervalSeconds: def.intervalSeconds,
    ammoCost: def.ammoCost,
    range: def.range,
    area: cfg.survival.comparison.area[id],
    effects: [],
    projectiles: def.projectileCount,
    fanDegrees: offsets.length > 1 ? Math.max(...offsets) - Math.min(...offsets) : 0,
    maxDistinctTargets: def.maxDistinctTargetsPerProjectile,
    damagePerProjectile: def.damagePerProjectile,
    secondTargetMultiplier: def.secondTargetDamageMultiplier,
    damagePerCharge: def.ammoCost > 0 ? def.damagePerActivation / def.ammoCost : def.damagePerActivation,
  };
}

type WeaponLike = Pick<WeaponView, 'id' | 'name' | 'instanceId' | 'family' | 'element' | 'rarity' | 'upgradeLevel' | 'affixes' | 'magazine' | 'magazineCapacity' | 'reserve' | 'reserveCapacity'>;

export function hudWeapon(cfg: GameConfig, w: WeaponLike, slot: number): HudWeapon {
  return {
    slot,
    id: w.id,
    shortName: WEAPON_SHORT_NAMES[w.id],
    name: w.name,
    element: w.element,
    magazine: w.magazine,
    magazineCapacity: w.magazineCapacity,
    reserve: w.reserve,
    reserveCapacity: w.reserveCapacity,
    instanceId: w.instanceId,
    family: w.family,
    rarity: w.rarity,
    upgradeLevel: w.upgradeLevel,
    affixes: w.affixes.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))),
    stats: weaponStats(cfg, w.id),
  };
}

function interactionView(s: GameSnapshot, cfg: GameConfig, ground: Map<string, GroundWeaponView>): HudInteraction {
  const p = s.player;
  const it = s.interaction;
  const freeSlot = s.slots.findIndex((w) => w === null);
  let target: HudInteraction['target'] = null;
  // Alvos novos da Etapa 3 (recipiente, terminal, porta, retorno) ficam em HudRun.interactionTarget.
  if (it.target && (it.target.kind === 'weapon' || it.target.kind === 'crate')) {
    const t = { ...it.target, kind: it.target.kind };
    const g = t.kind === 'weapon' ? ground.get(t.id) : undefined;
    const screen = worldToScreen(t);
    target = {
      kind: t.kind,
      id: t.id,
      screen,
      screenBounds: { x: screen.x - LOOT_BOX.pivotX, y: screen.y - LOOT_BOX.pivotY, w: LOOT_BOX.w, h: LOOT_BOX.h },
      action: t.kind === 'crate' ? 'open' : freeSlot === -1 ? 'compare' : 'pickup',
      freeSlot: t.kind === 'weapon' && freeSlot !== -1 ? freeSlot : null,
      weapon: g ? hudWeapon(cfg, g, -1) : null,
    };
  }
  let blockedReason: InteractionBlockedReason | null = null;
  if (!p.alive) blockedReason = 'dead';
  else if (s.phase === 'paused') blockedReason = 'paused';
  else if (p.dashing) blockedReason = 'dash';
  else if (p.healing) blockedReason = 'heal';
  const c = it.comparison;
  const current = c ? s.slots[c.slot] : null;
  const incoming = c ? ground.get(c.instanceId) : undefined;
  return {
    target,
    blockedReason,
    requiresRelease: it.requiresRelease,
    hold: { active: it.holdActive, progress: it.holdProgress },
    comparison:
      c && current && incoming ? { pickupId: c.pickupId, slot: c.slot, current: hudWeapon(cfg, current, c.slot), incoming: hudWeapon(cfg, incoming, -1) } : null,
  };
}

/** Etapa 3: o bloco arena do HUD v1 reflete o encontro finito da sala ativa (sem ondas: PRE_WAVE 0/0). */
function runArena(s: GameSnapshot): HudSnapshot['arena'] {
  const r = s.run;
  const room = r?.rooms.find((k) => k.roomId === r.activeRoomId);
  if (!room || room.encounter.totalWaves === 0) return { phase: 'PRE_WAVE', waveIndex: 0, waveCount: 0, remaining: 0 };
  const e = room.encounter;
  const phase: HudArenaPhase = e.phase === 'active' ? 'WAVE' : e.phase === 'between-waves' ? 'BETWEEN_WAVES' : e.phase === 'cleared' ? 'LOOT' : 'PRE_WAVE';
  return {
    phase,
    waveIndex: phase === 'PRE_WAVE' ? Math.min(e.totalWaves, e.waveIndex + 1) : e.waveIndex,
    waveCount: e.totalWaves,
    remaining: e.alive + e.spawnWarnings + e.pendingEmissions,
  };
}

/** Balcão da cabine no formato da UI (design/ui/etapa3-ciclo.md §15.1 CabinView). */
function hudCabin(s: GameSnapshot, cfg: GameConfig): HudCabin | null {
  const r = s.run;
  const v = r?.visit;
  if (!r || !v || !cfg.run) return null;
  const sv = cfg.survival;
  const offerWeapon = (o: (typeof v.offers)[number]): HudWeapon => {
    const def = cfg.weapons[o.definitionId];
    const meta = sv.weaponMeta[o.definitionId];
    return hudWeapon(
      cfg,
      {
        id: o.definitionId,
        name: def.name,
        instanceId: o.instanceId,
        family: meta.family,
        element: def.element,
        rarity: meta.rarity,
        upgradeLevel: meta.upgradeLevel,
        affixes: [...meta.affixes],
        magazine: def.magazineCapacity,
        magazineCapacity: def.magazineCapacity,
        reserve: cfg.run?.loot.acquisition.purchasedReserve ?? 0,
        reserveCapacity: def.reserveCapacity,
      },
      -1,
    );
  };
  const active = s.slots[s.player.activeWeaponSlot];
  const free = s.slots.findIndex((w) => w === null);
  const services = Object.fromEntries(
    (Object.keys(v.services) as Array<keyof typeof v.services>).map((k) => {
      const x = v.services[k];
      const target = k === 'ammo' && active ? { target: { slot: active.slot, reserve: active.reserve, reserveCapacity: active.reserveCapacity } } : {};
      return [k, { price: x.price, remaining: x.remaining, blockedReason: x.blockedReason, ...target }];
    }),
  ) as HudCabin['services'];
  return {
    visitId: v.visitId,
    preparingFloor: v.preparingFloor,
    preview: v.readOnly,
    revision: r.revision,
    coins: r.coins,
    hint: { hintId: v.hintId, text: v.hintText, firstEncounterSymbol: v.firstEncounterSymbol, shown: v.hintShown },
    closingNotice: v.sliceEndMessage,
    freeSlot: free === -1 ? null : free,
    offers: v.offers.map((o) => ({ offerId: o.offerId, weapon: offerWeapon(o), price: o.price, available: o.blockedReason === null, blockedReason: o.blockedReason })),
    services,
    sellQuotes: v.sellQuotes.map((q) => ({ slot: q.slot, instanceId: q.instanceId, value: q.value, origin: q.origin, pricePaid: q.pricePaid, blockedReason: q.blockedReason })),
    floorWeapons: s.groundWeapons.filter((g) => g.roomId === 'CABINE').map((g) => ({ pickupId: g.pickupId, weapon: hudWeapon(cfg, g, -1) })),
    departureWarnings: v.departureWarnings.map((w) => ({ ...w })),
  };
}

/** Texto curto do objetivo da sala ativa (proposta; a UI da T17/T20 pode substituir). */
const OBJECTIVE_TEXT: Readonly<Record<string, string>> = {
  'reach-exit': 'Alcance a saída',
  'finite-waves': 'Sobreviva às ondas',
  'restore-energy-after-waves': 'Sobreviva e restaure a energia (E no terminal)',
  'defeat-B001': 'Derrote o Zelador das Chaves',
};

function hudRun(s: GameSnapshot, ctx: HudContext): HudRun | undefined {
  const r = s.run;
  if (!r || !ctx.cfg.run) return undefined;
  const room = r.rooms.find((k) => k.roomId === r.activeRoomId);
  const t = s.interaction.target;
  const special = t && t.kind !== 'weapon' && t.kind !== 'crate' ? { kind: t.kind, id: t.id, screen: worldToScreen(t) } : null;
  const run = ctx.cfg.run;
  const enc = room?.encounter;
  let objectivePhase: HudRun['objectivePhase'] = null;
  if (room?.objectiveComplete) objectivePhase = 'complete';
  else if (enc?.phase === 'entry-delay') objectivePhase = 'sealed';
  else if (enc?.phase === 'active') objectivePhase = 'wave';
  else if (enc?.phase === 'between-waves') objectivePhase = 'between-waves';
  else if (enc?.phase === 'cleared' && room?.objective === 'restore-energy-after-waves') objectivePhase = 'terminal';
  const exit = room?.objective === 'reach-exit' ? r.doors[0] : undefined;
  const room0 = r.activeRoomId;
  const b = r.boss;
  return {
    flowState: r.flowState,
    floor: r.floor,
    environmentId: run.stage.environmentId,
    environmentName: run.environment.name,
    roomId: r.activeRoomId,
    objective: room ? (OBJECTIVE_TEXT[room.objective] ?? room.objective) : r.flowState === 'CABINE' ? 'Prepare-se no balcão' : '',
    objectiveKind: room?.objective ?? null,
    objectivePhase,
    objectiveComplete: room?.objectiveComplete ?? false,
    exitSide: exit ? exit.port : null,
    coins: r.coins,
    boss:
      b && !b.defeated
        ? {
            name: run.boss.name,
            affinity: run.boss.affinity,
            health: b.health,
            maxHealth: b.maxHealth,
            phase: b.phase,
            state: b.state,
            phaseThresholdFraction: run.boss.phaseThresholdFraction,
            armorOpen: b.armor === run.boss.armorDuringRecovery,
            supplyThresholds: run.boss.supplies.map((sp) => ({ id: sp.id, fraction: sp.unlockHealthFraction, unlocked: s.crates.find((c) => c.instanceId === sp.id)?.unlocked ?? false })),
          }
        : null,
    leftBehind:
      r.flowState === 'SAQUE'
        ? {
            capsules: s.capsules.filter((c) => c.roomId === room0).length,
            coins: r.coinPickups.filter((c) => c.roomId === room0).reduce((n, c) => n + c.value, 0),
            weapons: s.groundWeapons.filter((g) => g.roomId === room0).map((g) => ({ name: g.name, rarity: g.rarity })),
          }
        : null,
    confirmation: r.confirmation ? { ...r.confirmation } : null,
    lootLockedSeconds: r.flowState === 'SAQUE' && r.lootUnlockTick !== null ? Math.max(0, r.lootUnlockTick - s.tick) / ctx.cfg.stepHz : 0,
    interactionTarget: special,
    score: { total: r.score.total, label: r.score.label, multiplierTenths: r.score.multiplierTenths },
    death: r.death ? { ...r.death } : null,
    visit: r.visit ? { ...r.visit } : null,
    cabin: r.flowState === 'CABINE' && r.visit ? hudCabin(s, ctx.cfg) : null,
  };
}

export function buildHudSnapshot(s: GameSnapshot, ctx: HudContext): HudSnapshot {
  const p = s.player;
  const active = s.weapons[p.activeWeaponSlot];
  const def = active ? ctx.cfg.weapons[active.id] : null;

  let blockedReason: FireBlockedReason | null = null;
  if (!p.alive) blockedReason = 'dead';
  else if (s.phase === 'paused') blockedReason = 'paused';
  else if (p.dashing) blockedReason = 'dash';
  else if (p.healing) blockedReason = 'heal';
  else if (active && active.reload !== 'none') blockedReason = 'reload';
  else if (!active || !def || active.magazine < def.ammoCost) blockedReason = 'empty';
  const cooldownProgress =
    active && def && def.intervalSeconds > 0 ? Math.max(0, Math.min(1, 1 - active.cooldownRemaining / def.intervalSeconds)) : 1;

  // Raio morto centrado na referência da mira (Etapa 2: ombro; Etapa 1: pés).
  const dz = ctx.cfg.aim.deadZoneRadius;
  const dx = ctx.aimWorld.x - p.aimReference.x;
  const dy = ctx.aimWorld.y - p.aimReference.y;

  const threats: Array<{ screenBounds: Rect }> = [];
  for (const e of s.enemies) {
    threats.push({ screenBounds: spriteBox(e, E001_BOX) });
    if (e.attackArea) {
      const c = worldToScreen(e.attackArea);
      const r = e.attackArea.radius;
      threats.push({ screenBounds: { x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r } });
    }
  }

  const wave = s.wave;
  const arenaPhase = ARENA_PHASE[wave.phase];
  const arena = s.run ? runArena(s) : {
    phase: arenaPhase,
    waveIndex: arenaPhase === 'PRE_WAVE' ? Math.min(wave.totalWaves, wave.currentWave + 1) : wave.currentWave,
    waveCount: wave.totalWaves,
    remaining: wave.aliveEnemies + wave.spawnWarnings + wave.pendingEmissions,
  };
  return {
    contractVersion: CONTRACT_VERSION,
    tick: s.tick,
    mode: !p.alive ? 'DEAD' : s.phase === 'paused' ? 'PAUSED' : 'COMBAT',
    player: {
      health: p.health,
      maxHealth: p.maxHealth,
      shield: 0,
      flasks: p.flasks,
      maxFlasks: p.maxFlasks,
      screenFeet: worldToScreen(p),
      screenBounds: spriteBox(p, P07_BOX),
      protected: p.dashInvulnerable || p.postDamageProtected,
    },
    heal: { active: p.healing, progress: p.healProgress },
    dash: {
      charges: p.dashCharges,
      maxCharges: p.dashMaxCharges,
      rechargeProgress: p.dashCharges < p.dashMaxCharges ? p.dashRechargeProgress : null,
      active: p.dashing,
    },
    activeSlot: p.activeWeaponSlot,
    weapons: s.weapons.map((w) => hudWeapon(ctx.cfg, w, w.slot)),
    reload: {
      state: !active || active.reload === 'none' ? 'idle' : active.reload,
      progress: active ? active.reloadProgress : 0,
    },
    fire: {
      canFire: blockedReason === null && cooldownProgress >= 1,
      blockedReason,
      cooldownProgress,
    },
    aim: {
      screen: ctx.pointerScreen ?? worldToScreen(ctx.aimWorld),
      angleDegrees: p.aimAngleDeg,
      inDeadZone: dx * dx + dy * dy <= dz * dz,
    },
    arena,
    threats,
    capsules: s.capsules.map((c) => ({ id: c.id, screen: worldToScreen(c), remainingSeconds: c.remainingSeconds })),
    bindings: { ...DEFAULT_BINDINGS },
    settings: { ...ctx.settings },
    slots: s.slots.map((w) => (w ? hudWeapon(ctx.cfg, w, w.slot) : null)),
    groundWeapons: s.groundWeapons.map((g) => ({
      pickupId: g.pickupId,
      instanceId: g.instanceId,
      definitionId: g.id,
      shortName: WEAPON_SHORT_NAMES[g.id],
      rarity: g.rarity,
      screen: worldToScreen(g),
      distance: Math.hypot(g.x - p.x, g.y - p.y),
      weapon: hudWeapon(ctx.cfg, g, -1),
    })),
    crates: s.crates.map((c) => ({ id: c.instanceId, screen: worldToScreen(c), opened: c.opened })),
    hearts: s.hearts.map((h) => ({ id: h.id, screen: worldToScreen(h), remainingSeconds: h.remainingSeconds })),
    interaction: interactionView(s, ctx.cfg, new Map(s.groundWeapons.map((g) => [g.instanceId, g]))),
    ...runField(hudRun(s, ctx)),
  };
}

/** exactOptionalPropertyTypes: o campo só existe no stage 3. */
function runField(run: HudRun | undefined): { run?: HudRun } {
  return run ? { run } : {};
}

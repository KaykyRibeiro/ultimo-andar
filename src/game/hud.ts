// Projeção do estado completo no retrato do HUD (design/ui/etapa1-hud.md §9.1). Pura, sem Phaser.
import {
  CONTRACT_VERSION,
  WORLD_TO_SCREEN_OFFSET,
  type BindingAction,
  type FireBlockedReason,
  type GameSnapshot,
  type HudArenaPhase,
  type HudSettings,
  type HudSnapshot,
  type Rect,
  type Vec2,
  type WavePhase,
  type WeaponId,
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
};

export const DEFAULT_SETTINGS: HudSettings = { volume: 100, reduceShake: false, reduceFlashes: false };

/** Caixas de sprite pelo pivô dos pés (design/arte/guia-v0.md, Pivôs). */
const P07_BOX = { w: 48, h: 64, pivotX: 24, pivotY: 58 };
const E001_BOX = { w: 32, h: 32, pivotX: 16, pivotY: 23 };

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

  const dz = ctx.cfg.aim.deadZoneRadius;
  const dx = ctx.aimWorld.x - p.x;
  const dy = ctx.aimWorld.y - p.y;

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
    weapons: s.weapons.map((w) => ({
      slot: w.slot,
      id: w.id,
      shortName: WEAPON_SHORT_NAMES[w.id],
      name: w.name,
      element: ctx.cfg.weapons[w.id].element,
      magazine: w.magazine,
      magazineCapacity: w.magazineCapacity,
      reserve: w.reserve,
      reserveCapacity: w.reserveCapacity,
    })),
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
    arena: {
      phase: arenaPhase,
      waveIndex: arenaPhase === 'PRE_WAVE' ? Math.min(wave.totalWaves, wave.currentWave + 1) : wave.currentWave,
      waveCount: wave.totalWaves,
      remaining: wave.aliveEnemies + wave.spawnWarnings + wave.pendingEmissions,
    },
    threats,
    capsules: s.capsules.map((c) => ({ screen: worldToScreen(c) })),
    bindings: { ...DEFAULT_BINDINGS },
    settings: { ...ctx.settings },
  };
}

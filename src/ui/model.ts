// Regras de apresentação do HUD (design/ui/etapa1-hud.md). Puras, sem DOM: o HUD só traduz o retrato em estados visuais.
import type { GameEvent, HudSnapshot, HudWeapon, Rect, Vec2 } from '../shared/contract';

export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;

/** Painéis fixos em tela lógica (§4.1–4.3). O cartão ativo sobe 4u, por isso o painel inferior começa em 322. */
export const PANEL_RECTS = {
  status: { x: 8, y: 6, w: 208, h: 28 },
  wave: { x: 220, y: 4, w: 200, h: 16 },
  weapons: { x: 144, y: 322, w: 352, h: 34 },
} as const satisfies Record<string, Rect>;

export type PanelName = keyof typeof PANEL_RECTS;

/** Quadrado de 32 × 32u ao redor do ponteiro onde nada transitório é desenhado (§4.4). */
export const AIM_SAFE_HALF = 16;
/** Munição baixa: carregador ≤ ceil(capacidade × 0,3) e > 0 (§4.3, proposta-etapa1). */
export const LOW_AMMO_RATIO = 0.3;
/** Vida crítica: ≤ 30% (§4.1). */
export const CRITICAL_HEALTH_RATIO = 0.3;
export const PILL_HEIGHT = 12;
export const PILL_MARGIN = 4;

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function inflate(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}

export function aimSafeRect(aim: Vec2): Rect {
  return { x: aim.x - AIM_SAFE_HALF, y: aim.y - AIM_SAFE_HALF, w: 2 * AIM_SAFE_HALF, h: 2 * AIM_SAFE_HALF };
}

/** Escala inteira da página: maior S com 640S × 360S cabendo na janela, nunca menor que 1. */
export function computeScale(viewportWidth: number, viewportHeight: number): number {
  const s = Math.floor(Math.min(viewportWidth / LOGICAL_WIDTH, viewportHeight / LOGICAL_HEIGHT));
  return Number.isFinite(s) && s >= 1 ? s : 1;
}

// ------------------------------------------------------------------ vida, frascos, dash

/** Vida exibida: arredonda para cima; 0 só quando a vida lógica chegou a 0 (§4.1). */
export function displayHealth(health: number): number {
  if (health <= 0) return 0;
  return Math.max(1, Math.ceil(health - 1e-9));
}

export function isHealthCritical(health: number, maxHealth: number): boolean {
  return health > 0 && health <= maxHealth * CRITICAL_HEALTH_RATIO;
}

export type DashChargeState = 'ready' | 'recharging' | 'empty';

/** Estado de cada losango: prontas primeiro, depois a que está recuperando, depois vazias (recuperação sequencial). */
export function dashChargeStates(dash: HudSnapshot['dash']): DashChargeState[] {
  const out: DashChargeState[] = [];
  for (let i = 0; i < dash.maxCharges; i++) {
    if (i < dash.charges) out.push('ready');
    else if (i === dash.charges && dash.rechargeProgress !== null) out.push('recharging');
    else out.push('empty');
  }
  return out;
}

// ------------------------------------------------------------------ armas

export function lowAmmoThreshold(magazineCapacity: number): number {
  return Math.ceil(magazineCapacity * LOW_AMMO_RATIO);
}

export function isLowAmmo(w: HudWeapon): boolean {
  return w.magazine > 0 && w.magazine <= lowAmmoThreshold(w.magazineCapacity);
}

export function hasAnyAmmo(w: HudWeapon): boolean {
  return w.magazine > 0 || w.reserve > 0;
}

/** Estados persistentes de um cartão (§4.3). Transitórios (cancelada, VAZIO, +1) ficam no HUD. */
export function weaponCardStates(snap: HudSnapshot, slot: number): string[] {
  // v2: slots[] tem os três espaços (null = vazio); v1 só tinha weapons[].
  const w = Array.isArray(snap.slots) ? snap.slots[slot] : snap.weapons[slot];
  if (!w) return w === null ? ['empty-slot'] : [];
  const active = snap.activeSlot === slot;
  const states = [active ? 'active' : 'inactive'];
  if (isLowAmmo(w)) states.push('low');
  if (w.magazine === 0) states.push('empty');
  if (!hasAnyAmmo(w)) states.push('no-ammo');
  if (w.reserve >= w.reserveCapacity) states.push('reserve-full');
  if (active && snap.reload.state === 'reloading') states.push('reloading');
  if (active && snap.reload.state === 'waiting-cadence') states.push('waiting-cadence');
  return states;
}

/** Relógio de recarga em 4 formas discretas (§4.3: sem rotação suave). */
export function reloadGlyph(progress: number): string {
  const q = Math.min(3, Math.max(0, Math.floor(progress * 4)));
  return ['◔', '◑', '◕', '●'][q] ?? '◔';
}

// ------------------------------------------------------------------ aviso de munição (§4.5)

export type AmmoAlert = 'reload' | 'empty' | 'noReserve' | 'noAmmo' | 'reserveFull';

export const AMMO_ALERT_TEXT: Record<AmmoAlert, { icon: string; text: string }> = {
  reload: { icon: '▲', text: 'RECARREGUE [R]' },
  empty: { icon: '×', text: 'VAZIO — [R]' },
  noReserve: { icon: '⇄', text: 'SEM RESERVA — troque [1-3]' },
  noAmmo: { icon: '○', text: 'SEM MUNIÇÃO — pegue cápsulas' },
  reserveFull: { icon: 'MÁX', text: 'RESERVA CHEIA' },
};

/** Rótulo de tecla entre colchetes, com o mapa de ligações do retrato. */
export function alertText(kind: AmmoAlert, bindings: HudSnapshot['bindings']): string {
  switch (kind) {
    case 'reload':
      return `RECARREGUE [${bindings.reload}]`;
    case 'empty':
      return `VAZIO — [${bindings.reload}]`;
    case 'noReserve':
      return `SEM RESERVA — troque [${bindings.weapon1}-${bindings.weapon3}]`;
    default:
      return AMMO_ALERT_TEXT[kind].text;
  }
}

/** Qual aviso vale agora para a arma ativa; `onFullCapsule` = sobre cápsula com a reserva da ativa cheia. */
export function ammoAlert(snap: HudSnapshot, onFullCapsule: boolean): AmmoAlert | null {
  const w = snap.weapons[snap.activeSlot];
  if (!w) return null;
  if (snap.weapons.every((x) => !hasAnyAmmo(x))) return 'noAmmo';
  const lowOrEmpty = w.magazine === 0 || isLowAmmo(w);
  if (lowOrEmpty && w.reserve === 0) {
    const other = snap.weapons.some((x) => x.slot !== w.slot && x.magazine > 0);
    if (other) return 'noReserve';
  }
  if (w.magazine === 0 && w.reserve > 0) return 'empty';
  if (isLowAmmo(w) && w.reserve > 0) return 'reload';
  if (onFullCapsule) return 'reserveFull';
  return null;
}

export type PillAnchor = 'A' | 'B' | 'C' | 'D';
export const PILL_ANCHORS: readonly PillAnchor[] = ['A', 'B', 'C', 'D'];

export function pillRect(anchor: PillAnchor, feet: Vec2, width: number): Rect {
  const h = PILL_HEIGHT;
  let cx: number;
  let cy: number;
  switch (anchor) {
    case 'A':
      cx = feet.x;
      cy = feet.y - 70;
      break;
    case 'B':
      cx = feet.x;
      cy = feet.y + 16;
      break;
    case 'C':
      cx = feet.x + 30 + width / 2;
      cy = feet.y - 32;
      break;
    case 'D':
      cx = feet.x - 30 - width / 2;
      cy = feet.y - 32;
      break;
  }
  return { x: cx - width / 2, y: cy - h / 2, w: width, h };
}

/** `obstacles`: retângulos extras a evitar (Etapa 2: rótulo do alvo e painel de comparação, posicionados antes). */
export function pillAnchorValid(r: Rect, aim: Vec2, obstacles: readonly Rect[] = []): boolean {
  if (r.x < 0 || r.y < 0 || r.x + r.w > LOGICAL_WIDTH || r.y + r.h > LOGICAL_HEIGHT) return false;
  const padded = inflate(r, PILL_MARGIN);
  if (rectsIntersect(padded, aimSafeRect(aim))) return false;
  for (const p of Object.values(PANEL_RECTS)) if (rectsIntersect(padded, p)) return false;
  for (const o of obstacles) if (rectsIntersect(padded, o)) return false;
  return true;
}

/** Primeira âncora válida em A→D, mantendo a atual enquanto ela continuar válida (histerese). */
export function choosePillAnchor(
  feet: Vec2,
  width: number,
  aim: Vec2,
  current: PillAnchor | null,
  obstacles: readonly Rect[] = [],
): { anchor: PillAnchor; rect: Rect } | null {
  if (current) {
    const rect = pillRect(current, feet, width);
    if (pillAnchorValid(rect, aim, obstacles)) return { anchor: current, rect };
  }
  for (const anchor of PILL_ANCHORS) {
    const rect = pillRect(anchor, feet, width);
    if (pillAnchorValid(rect, aim, obstacles)) return { anchor, rect };
  }
  return null;
}

// ------------------------------------------------------------------ painéis transparentes (§4.7)

const CAPSULE_HALF = 6;

export function panelObstructed(panel: Rect, snap: HudSnapshot): boolean {
  if (rectsIntersect(panel, snap.player.screenBounds)) return true;
  if (rectsIntersect(panel, aimSafeRect(snap.aim.screen))) return true;
  for (const t of snap.threats) if (rectsIntersect(panel, t.screenBounds)) return true;
  for (const c of snap.capsules) {
    const r = { x: c.screen.x - CAPSULE_HALF, y: c.screen.y - CAPSULE_HALF, w: 2 * CAPSULE_HALF, h: 2 * CAPSULE_HALF };
    if (rectsIntersect(panel, r)) return true;
  }
  return false;
}

// ------------------------------------------------------------------ mira (§4.4)

export interface CrosshairView {
  weaponId: string;
  states: string[];
  /** Afastamento extra dos braços em u (0…2), pela cadência. */
  spread: number;
  /** Anel de recarga 0…1, ou null. */
  reloadProgress: number | null;
}

export function crosshairView(snap: HudSnapshot): CrosshairView {
  const w = snap.weapons[snap.activeSlot];
  const states: string[] = [];
  const blocked = snap.fire.blockedReason;
  if (blocked && blocked !== 'empty') states.push('blocked');
  if (w && w.magazine === 0) states.push('empty');
  if (snap.aim.inDeadZone) states.push('dead-zone');
  if (snap.reload.state === 'reloading') states.push('reloading');
  const cooling = snap.fire.cooldownProgress < 1;
  if (cooling) states.push('cooldown');
  if (states.length === 0) states.push('ready');
  return {
    weaponId: w?.id ?? 'W001',
    states,
    spread: cooling ? 2 * (1 - snap.fire.cooldownProgress) : 0,
    reloadProgress: snap.reload.state === 'reloading' ? snap.reload.progress : null,
  };
}

// ------------------------------------------------------------------ onda (§4.2)

export function waveText(arena: HudSnapshot['arena']): string {
  switch (arena.phase) {
    case 'PRE_WAVE':
      return `Prepare-se — onda ${arena.waveIndex}/${arena.waveCount}`;
    case 'WAVE':
      return `ONDA ${arena.waveIndex}/${arena.waveCount} · ${arena.remaining} restantes`;
    case 'BETWEEN_WAVES':
      return `Onda ${arena.waveIndex} concluída — próxima em breve`;
    case 'LOOT':
      return 'ARENA LIMPA — colete as cápsulas';
  }
}

// ------------------------------------------------------------------ tela de morte (§7)

export type PlayerDiedEvent = Extract<GameEvent, { type: 'playerDied' }>;

/** Morte: painel aparece 0,8 s depois do evento; botões travados por mais 0,6 s. */
export const DEATH_PANEL_DELAY_MS = 800;
export const DEATH_INPUT_LOCK_MS = 600;

export type DeathScreenPhase = 'hidden' | 'locked' | 'ready';

export function deathScreenPhase(msSinceDeath: number): DeathScreenPhase {
  if (msSinceDeath < DEATH_PANEL_DELAY_MS) return 'hidden';
  if (msSinceDeath < DEATH_PANEL_DELAY_MS + DEATH_INPUT_LOCK_MS) return 'locked';
  return 'ready';
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface DeathSummary {
  cause: string;
  last5s: string;
  wave: string;
  kills: string;
  time: string;
  seed: string;
  weapons: string;
}

/** `weapons`: os espaços na ordem (slots[] da v2, com null para vazio, que aparece como `[n] —`). */
export function deathSummary(e: PlayerDiedEvent, weapons: ReadonlyArray<HudWeapon | null>, waveCount: number): DeathSummary {
  const cause = e.cause
    ? `${e.cause.attackName} — ${e.cause.enemyName} (${Math.round(e.cause.amount)})`
    : 'Desconhecida';
  const top = e.topDamageLast5s;
  const last5s = top
    ? `${top.enemyName} — ${Math.round(top.total)} (${top.hits} ${top.hits === 1 ? 'golpe' : 'golpes'})`
    : 'Nenhum dano registrado';
  return {
    cause,
    last5s,
    wave: `${e.waveIndex}/${waveCount}`,
    kills: `${e.kills}/${e.totalEnemies}`,
    time: formatClock(e.activeSeconds),
    seed: String(e.seed),
    weapons: weapons.map((w, i) => (w ? `${w.shortName} ${w.magazine}/${w.reserve}` : `[${i + 1}] —`)).join(' · '),
  };
}

// ------------------------------------------------------------------ menus

/** Índice seguinte em lista circular (Tab, setas). */
export function cycleIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta < 0 ? length - 1 : 0;
  return (((current + delta) % length) + length) % length;
}

/** Controle deslizante de volume: setas ajustam em 10, limitado a 0…100. */
export function stepVolume(value: number, direction: -1 | 1): number {
  return Math.max(0, Math.min(100, Math.round(value) + direction * 10));
}

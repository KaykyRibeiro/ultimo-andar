// Regras de apresentação da sobrevivência (design/ui/etapa2-inventario.md). Puras, sem DOM.
// Rótulos de arma no chão, painel de comparação, anel do E, avisos e marcadores de expiração.
import type { ComparisonCancelReason, HudInteraction, HudSnapshot, HudWeapon, Rect, Vec2 } from '../shared/contract';
import { aimSafeRect, inflate, LOGICAL_HEIGHT, LOGICAL_WIDTH, PANEL_RECTS, rectsIntersect } from './model';

/** Largura estimada de um caractere da fonte monoespaçada de 8u (a mesma estimativa da pílula da Etapa 1). */
export const CHAR_W = 5;
/** Etiqueta discreta: armas a até 96 unidades dos pés (§5.1). */
export const DISCRETE_TAG_RADIUS = 96;
export const DISCRETE_TAG_HEIGHT = 12;
export const WEAPON_LABEL_SIZE = { w: 128, h: 46 } as const;
export const CRATE_LABEL_SIZE = { w: 112, h: 34 } as const;
export const KEY_ONLY_SIZE = 16;
export const LABEL_MARGIN = 4;
export const COMPARE_PANEL_SIZE = { w: 288, h: 156 } as const;
/** Troca de posição do painel por conflito que não seja a mira: no máximo a cada 0,3 s (§6.1). */
export const COMPARE_REPOSITION_MS = 300;
export const HOLD_SEGMENTS = 12;
export const EXPIRY_WARNING_SECONDS = 5;
export const MAX_EXPIRY_MARKERS = 24;
export const EXPIRY_MARKER_SIZE = { w: 12, h: 13 } as const;

// ------------------------------------------------------------------ textos

const ELEMENTS: Record<string, { icon: string; label: string }> = {
  fisico: { icon: '■', label: 'Físico' },
  físico: { icon: '■', label: 'Físico' },
};

const FAMILIES: Record<string, string> = { pistola: 'Pistola', revolver: 'Revólver', escopeta: 'Escopeta' };

/** Ícone de forma própria por elemento + nome (§4.1). Elemento desconhecido ganha losango vazio, nunca só cor. */
export function elementView(element: string): { icon: string; label: string } {
  return ELEMENTS[element] ?? { icon: '◇', label: capitalize(element) };
}

export function familyLabel(family: string): string {
  return FAMILIES[family] ?? capitalize(family);
}

export function rarityLabel(rarity: string): string {
  return rarity.toUpperCase();
}

function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** Número com vírgula decimal, sem zeros sobrando (28.8 → "28,8"). */
export function decimal(n: number, digits = 1): string {
  return String(Number(n.toFixed(digits))).replace('.', ',');
}

export function formatInterval(seconds: number): string {
  return `${seconds.toFixed(2).replace('.', ',')} s`;
}

// ------------------------------------------------------------------ cartões de arma (§4.1)

/** Espaço n do retrato: slots[] (v2, com null) ou weapons[] (v1, só ocupados). */
export function slotWeapon(snap: HudSnapshot, slot: number): HudWeapon | null {
  if (Array.isArray(snap.slots)) return snap.slots[slot] ?? null;
  return snap.weapons[slot] ?? null;
}

export function slotCount(snap: HudSnapshot): number {
  return Array.isArray(snap.slots) ? snap.slots.length : 3;
}

/** Espaços (1-based para exibição pela tecla) cuja arma ainda tem lugar na reserva, exceto o ativo. */
export function slotsWithReserveRoom(snap: HudSnapshot): number[] {
  const out: number[] = [];
  for (let i = 0; i < slotCount(snap); i++) {
    const w = slotWeapon(snap, i);
    if (w && i !== snap.activeSlot && w.reserve < w.reserveCapacity) out.push(i);
  }
  return out;
}

/** Texto do aviso de reserva cheia (§9). */
export function reserveFullText(snap: HudSnapshot): string {
  const keys = [snap.bindings.weapon1, snap.bindings.weapon2, snap.bindings.weapon3];
  const room = slotsWithReserveRoom(snap);
  if (room.length === 0) return 'RESERVA CHEIA — cápsula fica no chão';
  return `RESERVA CHEIA — troque de arma ${room.map((i) => `[${keys[i] ?? i + 1}]`).join(' ')}`;
}

// ------------------------------------------------------------------ rótulo do alvo (§5.2)

export type LabelCommandKind = 'pickup' | 'compare' | 'hold' | 'holding' | 'blocked' | 'release' | 'open';

export interface LabelCommand {
  kind: LabelCommandKind;
  /** Desenhar a tecla antes do texto (o texto vem sem ela). */
  showKey: boolean;
  text: string;
  /** Linha completa como lida, com `(E)`. */
  full: string;
}

/** Linha de comando (L4 da arma, L3 da caixa) conforme o estado da interação. */
export function labelCommand(it: HudInteraction, key: string): LabelCommand | null {
  const t = it.target;
  if (!t) return null;
  const withKey = (kind: LabelCommandKind, text: string): LabelCommand => ({ kind, showKey: true, text, full: `(${key}) ${text}` });
  const plain = (kind: LabelCommandKind, text: string): LabelCommand => ({ kind, showKey: false, text, full: text });
  if (it.requiresRelease) return plain('release', `Solte ${key}`);
  if (it.blockedReason === 'dash' || it.blockedReason === 'heal') {
    return withKey('blocked', `indisponível — ${it.blockedReason === 'dash' ? 'em dash' : 'curando'}`);
  }
  if (t.kind === 'crate') return withKey('open', 'Abrir');
  // target.id é o instanceId; a comparação guarda a instância que entra.
  const comparing = it.comparison !== null && it.comparison.incoming.instanceId === t.id;
  if (comparing && it.hold.active) return withKey('holding', 'Trocando…');
  if (comparing) return withKey('hold', 'Segure para trocar');
  if (t.action === 'pickup' && t.freeSlot !== null) return withKey('pickup', `Recolher → espaço [${t.freeSlot + 1}]`);
  return withKey('compare', 'Comparar e trocar');
}

/** Linhas do rótulo completo da arma: nome, classe · elemento, raridade · munição viva. */
export function weaponLabelLines(w: HudWeapon): [string, string, string] {
  const el = elementView(w.element);
  const rarity = capitalize(w.rarity) + (w.upgradeLevel > 0 ? ` +${w.upgradeLevel}` : '');
  return [w.name.toUpperCase(), `${familyLabel(w.family)} · ${el.icon} ${el.label}`, `${rarity} · munição ${w.magazine}/${w.reserve}`];
}

// ------------------------------------------------------------------ posicionamento

export type LabelAnchor = 'A' | 'B' | 'C' | 'D';
export const LABEL_ANCHORS: readonly LabelAnchor[] = ['A', 'B', 'C', 'D'];

/** Retângulo do rótulo de tamanho w × h em cada âncora relativa ao ponto do pickup (§5.3). */
export function labelRect(anchor: LabelAnchor, p: Vec2, w: number, h: number): Rect {
  let cx = p.x;
  let cy = p.y;
  switch (anchor) {
    case 'A':
      cy = p.y - 36 - h / 2;
      break;
    case 'B':
      cy = p.y + 10 + h / 2;
      break;
    case 'C':
      cx = p.x + 24 + w / 2;
      cy = p.y - 16;
      break;
    case 'D':
      cx = p.x - 24 - w / 2;
      cy = p.y - 16;
      break;
  }
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function insideScreen(r: Rect): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= LOGICAL_WIDTH && r.y + r.h <= LOGICAL_HEIGHT;
}

/** Livre se cabe na tela e, com a margem, não toca a área da mira, os painéis fixos nem os obstáculos. */
export function rectIsFree(r: Rect, aim: Vec2, obstacles: readonly Rect[], margin = LABEL_MARGIN): boolean {
  if (!insideScreen(r)) return false;
  const padded = inflate(r, margin);
  if (rectsIntersect(padded, aimSafeRect(aim))) return false;
  for (const p of Object.values(PANEL_RECTS)) if (rectsIntersect(padded, p)) return false;
  for (const o of obstacles) if (rectsIntersect(padded, o)) return false;
  return true;
}

export type LabelPlacement =
  | { anchor: LabelAnchor; rect: Rect }
  | { anchor: 'key-only'; rect: Rect }
  | { anchor: 'hidden'; rect: null };

/**
 * Primeira âncora livre A→D, mantendo a atual enquanto ela seguir livre (histerese).
 * Sem lugar: só a tecla de 16u sobre o pickup, se ela não tocar a mira; senão, nada (§5.3).
 */
export function chooseLabelPlacement(
  p: Vec2,
  size: { w: number; h: number },
  aim: Vec2,
  obstacles: readonly Rect[],
  current: LabelAnchor | null,
): LabelPlacement {
  if (current) {
    const rect = labelRect(current, p, size.w, size.h);
    if (rectIsFree(rect, aim, obstacles)) return { anchor: current, rect };
  }
  for (const anchor of LABEL_ANCHORS) {
    const rect = labelRect(anchor, p, size.w, size.h);
    if (rectIsFree(rect, aim, obstacles)) return { anchor, rect };
  }
  const key = { x: p.x - KEY_ONLY_SIZE / 2, y: p.y - 12 - KEY_ONLY_SIZE / 2, w: KEY_ONLY_SIZE, h: KEY_ONLY_SIZE };
  if (!rectsIntersect(key, aimSafeRect(aim))) return { anchor: 'key-only', rect: key };
  return { anchor: 'hidden', rect: null };
}

// ------------------------------------------------------------------ painel de comparação (§6.1)

export type ComparePosition = 'R-alto' | 'L-alto' | 'R-baixo' | 'L-baixo';

export const COMPARE_RECTS: Record<ComparePosition, Rect> = {
  'R-alto': { x: 340, y: 40, w: 288, h: 156 },
  'L-alto': { x: 12, y: 40, w: 288, h: 156 },
  'R-baixo': { x: 340, y: 164, w: 288, h: 156 },
  'L-baixo': { x: 12, y: 164, w: 288, h: 156 },
};

/** Lado oposto a P07 primeiro, alto antes de baixo. */
export function comparePreference(playerScreenX: number): ComparePosition[] {
  return playerScreenX < LOGICAL_WIDTH / 2 ? ['R-alto', 'L-alto', 'R-baixo', 'L-baixo'] : ['L-alto', 'R-alto', 'L-baixo', 'R-baixo'];
}

function compareConflicts(r: Rect, aim: Vec2, obstacles: readonly Rect[]): { aim: boolean; other: boolean } {
  const padded = inflate(r, LABEL_MARGIN);
  return { aim: rectsIntersect(padded, aimSafeRect(aim)), other: obstacles.some((o) => rectsIntersect(padded, o)) };
}

/**
 * Posição do painel. Conflito com a mira troca no mesmo quadro; outros conflitos só trocam se a última troca
 * foi há ≥ 0,3 s. Sem lugar livre: 'hidden' (fica só o rótulo do alvo com o anel).
 */
export function chooseComparePosition(
  playerScreenX: number,
  aim: Vec2,
  obstacles: readonly Rect[],
  current: ComparePosition | 'hidden' | null,
  msSinceLastMove: number,
): ComparePosition | 'hidden' {
  if (current && current !== 'hidden') {
    const c = compareConflicts(COMPARE_RECTS[current], aim, obstacles);
    if (!c.aim && (!c.other || msSinceLastMove < COMPARE_REPOSITION_MS)) return current;
  }
  for (const pos of comparePreference(playerScreenX)) {
    const c = compareConflicts(COMPARE_RECTS[pos], aim, obstacles);
    if (!c.aim && !c.other) return pos;
  }
  return 'hidden';
}

// ------------------------------------------------------------------ painel de comparação (§6.2–6.3)

export type Delta = 'up' | 'down' | 'equal' | 'none';

export interface CompareRow {
  /** Campos de comparison.fields que a linha cobre (o primeiro é o nome da linha). */
  fields: string[];
  label: string;
  current: string;
  incoming: string;
  delta: Delta;
}

const DELTA_MARK: Record<Delta, string> = { up: ' ▲', down: ' ▼', equal: ' =', none: '' };

/** Sentido de "melhor" (§6.2): maior é melhor, salvo quando `lowerIsBetter`. */
export function delta(current: number, incoming: number, lowerIsBetter = false): Delta {
  if (Math.abs(current - incoming) < 1e-9) return 'equal';
  const better = lowerIsBetter ? incoming < current : incoming > current;
  return better ? 'up' : 'down';
}

export function damageText(w: HudWeapon): string {
  const s = w.stats;
  switch (s.damageMeaning) {
    case 'first-target-plus-sixty-percent-second':
      return `${decimal(s.damagePerActivation)} (+${decimal(s.damagePerProjectile * s.secondTargetMultiplier)} no 2º)`;
    case 'sum-of-six-pellets':
      return `${decimal(s.damagePerActivation)} (${s.projectiles} × ${decimal(s.damagePerProjectile)})`;
    default:
      return `${decimal(s.damagePerActivation)} (1 alvo)`;
  }
}

export function areaText(w: HudWeapon): string {
  const s = w.stats;
  switch (s.area) {
    case 'pierce-two-distinct-targets':
      return `até ${s.maxDistinctTargets} alvos em linha; 2º recebe ${Math.round(s.secondTargetMultiplier * 100)}%`;
    case 'six-pellets-fifty-degree-fan':
      return `${s.projectiles} pellets em leque de ${decimal(s.fanDegrees)}°`;
    default:
      return 'alvo único';
  }
}

/** Papel da definição (texto de UI, tabela 6.3). O primeiro trecho é o resumo usado na linha "troca". */
export function roleText(w: HudWeapon): string {
  switch (w.stats.area) {
    case 'pierce-two-distinct-targets':
      return 'perfuração, cadência baixa';
    case 'six-pellets-fifty-degree-fan':
      return `leque curto, alcance ${decimal(w.stats.range)}`;
    default:
      return 'cadência alta, alvo único';
  }
}

export function tradeoffText(current: HudWeapon, incoming: HudWeapon): string {
  if (current.id === incoming.id) return 'mesma arma — muda só a munição';
  const short = (w: HudWeapon): string => roleText(w).split(',')[0]!.trim();
  return `perde: ${short(current)} · ganha: ${short(incoming)}`;
}

function costText(w: HudWeapon): string {
  const n = w.stats.ammoCost;
  const base = `${n} carga/ativação`;
  return w.stats.projectiles > 1 ? `${base} (${n} = ${w.stats.projectiles} pellets)` : base;
}

function listOrNone(items: readonly string[]): string {
  return items.length > 0 ? items.join(', ') : 'nenhum';
}

/** Todas as linhas do painel, valores vivos; marcadores só na coluna NO CHÃO e só em atributos da definição. */
export function comparisonRows(current: HudWeapon, incoming: HudWeapon): CompareRow[] {
  const cls = (w: HudWeapon): string => {
    const el = elementView(w.element);
    return `${w.family} · ${el.icon} ${el.label.toLowerCase()}`;
  };
  const rarity = (w: HudWeapon): string => `${w.rarity} +${w.upgradeLevel}`;
  const c = current.stats;
  const i = incoming.stats;
  return [
    { fields: ['name'], label: 'nome', current: current.name, incoming: incoming.name, delta: 'none' },
    { fields: ['family', 'element'], label: 'classe', current: cls(current), incoming: cls(incoming), delta: 'none' },
    { fields: ['rarity', 'upgradeLevel'], label: 'raridade', current: rarity(current), incoming: rarity(incoming), delta: 'none' },
    { fields: ['affixes'], label: 'afixos', current: listOrNone(current.affixes), incoming: listOrNone(incoming.affixes), delta: 'none' },
    {
      fields: ['damagePerActivation'],
      label: 'dano/ativ.',
      current: damageText(current),
      incoming: damageText(incoming),
      delta: delta(c.damagePerActivation, i.damagePerActivation),
    },
    {
      fields: ['intervalSeconds'],
      label: 'intervalo',
      current: formatInterval(c.intervalSeconds),
      incoming: formatInterval(i.intervalSeconds),
      delta: delta(c.intervalSeconds, i.intervalSeconds, true),
    },
    { fields: ['ammoCost'], label: 'custo', current: costText(current), incoming: costText(incoming), delta: delta(c.ammoCost, i.ammoCost, true) },
    {
      fields: ['magazine', 'magazineCapacity'],
      label: 'carregador',
      current: `${current.magazine} / ${current.magazineCapacity}`,
      incoming: `${incoming.magazine} / ${incoming.magazineCapacity}`,
      delta: delta(current.magazineCapacity, incoming.magazineCapacity),
    },
    {
      fields: ['reserve', 'reserveCapacity'],
      label: 'reserva',
      current: `${current.reserve} / ${current.reserveCapacity}`,
      incoming: `${incoming.reserve} / ${incoming.reserveCapacity}`,
      delta: delta(current.reserveCapacity, incoming.reserveCapacity),
    },
    { fields: ['range'], label: 'alcance', current: decimal(c.range), incoming: decimal(i.range), delta: delta(c.range, i.range) },
    { fields: ['area'], label: 'área', current: areaText(current), incoming: areaText(incoming), delta: 'none' },
    { fields: ['effects'], label: 'efeitos', current: listOrNone(c.effects), incoming: listOrNone(i.effects), delta: 'none' },
    { fields: ['synergyTradeoff'], label: 'troca', current: tradeoffText(current, incoming), incoming: '', delta: 'none' },
  ];
}

export function deltaMark(d: Delta): string {
  return DELTA_MARK[d];
}

// ------------------------------------------------------------------ progresso do E (§7)

/** Quadro do anel f00…f15: floor(clamp(p) × 15); f15 (✓) só com progresso 1. */
export function holdFrame(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return Math.floor(p * 15 + 1e-9);
}

export function holdFrameName(progress: number): string {
  return `f${String(holdFrame(progress)).padStart(2, '0')}`;
}

/** Barra de 12 segmentos ▰/▱ do rodapé. */
export function holdBar(progress: number): string {
  const p = Math.min(1, Math.max(0, progress));
  const filled = p >= 1 ? HOLD_SEGMENTS : Math.floor(p * HOLD_SEGMENTS + 1e-9);
  return '▰'.repeat(filled) + '▱'.repeat(HOLD_SEGMENTS - filled);
}

// ------------------------------------------------------------------ cancelamentos e avisos

/** Motivo exibido por 1 s ao cancelar a comparação; pausa, morte e Esc fecham sem texto (§6.4). */
export function cancelReasonText(reason: ComparisonCancelReason): string | null {
  switch (reason) {
    case 'out-of-range':
      return 'fora de alcance';
    case 'line-of-sight-lost':
      return 'sem visão';
    case 'active-slot-change':
      return 'espaço mudou';
    case 'dash-start':
      return 'dash';
    case 'heal-start':
      return 'cura';
    case 'target-invalid':
      return 'alvo sumiu';
    default:
      return null;
  }
}

// ------------------------------------------------------------------ expiração (§10.2)

export interface ExpiryMarker {
  kind: 'capsule' | 'heart';
  id: number;
  screen: Vec2;
  dots: number;
}

/** Um ponto por segundo restante, de 5 a 1. */
export function expiryDots(remainingSeconds: number): number {
  return Math.min(EXPIRY_WARNING_SECONDS, Math.max(0, Math.ceil(remainingSeconds - 1e-9)));
}

export function expiryMarkerRect(screen: Vec2): Rect {
  const { w, h } = EXPIRY_MARKER_SIZE;
  return { x: screen.x - w / 2, y: screen.y - 14 - h / 2, w, h };
}

/**
 * Itens nos últimos 5 s, no máximo os 24 mais perto de P07; some quem tocar a área da mira
 * (o marcador está preso ao item, então não desvia).
 */
export function expiryMarkers(snap: HudSnapshot): ExpiryMarker[] {
  const feet = snap.player.screenFeet;
  const all: Array<ExpiryMarker & { d: number }> = [];
  const add = (kind: ExpiryMarker['kind'], items: ReadonlyArray<{ id: number; screen: Vec2; remainingSeconds: number }>): void => {
    for (const it of items) {
      if (!(it.remainingSeconds > 0 && it.remainingSeconds <= EXPIRY_WARNING_SECONDS)) continue;
      all.push({ kind, id: it.id, screen: it.screen, dots: expiryDots(it.remainingSeconds), d: Math.hypot(it.screen.x - feet.x, it.screen.y - feet.y) });
    }
  };
  add('capsule', snap.capsules ?? []);
  add('heart', snap.hearts ?? []);
  all.sort((a, b) => a.d - b.d || (a.kind === b.kind ? a.id - b.id : a.kind === 'capsule' ? -1 : 1));
  const safe = aimSafeRect(snap.aim.screen);
  return all
    .slice(0, MAX_EXPIRY_MARKERS)
    .filter((m) => !rectsIntersect(expiryMarkerRect(m.screen), safe))
    .map(({ kind, id, screen, dots }) => ({ kind, id, screen, dots }));
}

// ------------------------------------------------------------------ etiquetas discretas (§5.1)

export interface DiscreteTag {
  pickupId: string;
  text: string;
  rarity: string;
  rect: Rect;
}

export function discreteTags(snap: HudSnapshot): DiscreteTag[] {
  const target = snap.interaction?.target;
  const safe = aimSafeRect(snap.aim.screen);
  const out: DiscreteTag[] = [];
  for (const g of snap.groundWeapons ?? []) {
    if (g.distance > DISCRETE_TAG_RADIUS) continue;
    if (target && target.kind === 'weapon' && target.id === g.instanceId) continue;
    const w = (g.shortName.length + 2) * CHAR_W + 4;
    const rect = { x: g.screen.x - w / 2, y: g.screen.y - 40 - DISCRETE_TAG_HEIGHT / 2, w, h: DISCRETE_TAG_HEIGHT };
    if (rectsIntersect(rect, safe) || !insideScreen(rect)) continue;
    out.push({ pickupId: g.pickupId, text: g.shortName, rarity: g.rarity, rect });
  }
  return out;
}

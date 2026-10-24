// Instância de arma: identidade (Etapa 2), carregador, reserva, cadência e recarga interrompível.
// Um único registro autoritativo por instanceId na tentativa; mover a arma (espaço ↔ chão) só muda location.
// Relógios são instantes absolutos do tempo de simulação: uma ação iniciada no instante t com duração D
// conclui no primeiro passo em que agora >= t + D, sem arredondar a duração e sem depender da ordem do passo.
import type { ReloadPhase, Vec2 } from '../../shared/contract';
import type { WeaponDef, WeaponMeta } from '../config';
import { TIME_EPS } from './math';

export type WeaponLocation = { kind: 'slot'; slotIndex: number } | { kind: 'ground'; position: Vec2 };

export interface WeaponInstance {
  /** Imutável e nunca reutilizado na tentativa. */
  readonly instanceId: string;
  readonly def: WeaponDef;
  readonly family: string;
  readonly element: string;
  readonly rarity: string;
  readonly upgradeLevel: number;
  /** Preservados por referência na transferência; nenhum efeito é aplicado nesta etapa. */
  readonly affixes: readonly unknown[];
  location: WeaponLocation;
  magazine: number;
  reserve: number;
  /** nextActivationAt: instante em que a cadência libera nova ativação; corre também inativa, no chão ou em dash. */
  readyAt: number;
  reload: ReloadPhase;
  /** Início da contagem de reloadSeconds (fim da cadência pendente, se havia). */
  reloadStartAt: number;
  reloadEndsAt: number;
  /** Etapa 3 (venda): origem e preço efetivamente pago; repegar no chão conserva. */
  acquisitionOrigin: AcquisitionOrigin;
  priceActuallyPaid: number | null;
  paidUpgradeCost: number;
}

/** initial: loadout; found: mapa/recipiente/recompensa; purchased: loja; qa: fixture de teste. */
export type AcquisitionOrigin = 'initial' | 'found' | 'purchased' | 'qa';

export interface CreateWeaponInput {
  instanceId: string;
  def: WeaponDef;
  meta: WeaponMeta;
  magazine: number;
  reserve: number;
  location: WeaponLocation;
  nextActivationAt: number;
  /** Fixture QA: afixos opacos a preservar. Padrão: os da definição (vazios). */
  affixes?: readonly unknown[];
  acquisitionOrigin?: AcquisitionOrigin;
  priceActuallyPaid?: number | null;
}

/** Munição fora de [0, capacidade] ou não inteira invalida a instância (não é normalizada para cheia). */
export function validAmmo(def: WeaponDef, magazine: number, reserve: number): boolean {
  return (
    Number.isInteger(magazine) &&
    Number.isInteger(reserve) &&
    magazine >= 0 &&
    reserve >= 0 &&
    magazine <= def.magazineCapacity &&
    reserve <= def.reserveCapacity
  );
}

/** Cria o registro uma única vez; campos imutáveis vêm da definição. Retorna null se a munição é inválida. */
export function createWeaponInstance(input: CreateWeaponInput): WeaponInstance | null {
  if (!input.instanceId || !validAmmo(input.def, input.magazine, input.reserve)) return null;
  return {
    instanceId: input.instanceId,
    def: input.def,
    family: input.meta.family,
    element: input.def.element,
    rarity: input.meta.rarity,
    upgradeLevel: input.meta.upgradeLevel,
    affixes: input.affixes ?? input.meta.affixes,
    location: input.location,
    magazine: input.magazine,
    reserve: input.reserve,
    readyAt: input.nextActivationAt,
    reload: 'none',
    reloadStartAt: 0,
    reloadEndsAt: 0,
    acquisitionOrigin: input.acquisitionOrigin ?? 'initial',
    priceActuallyPaid: input.priceActuallyPaid ?? null,
    paidUpgradeCost: 0,
  };
}

export function cadenceReady(w: WeaponInstance, now: number): boolean {
  return now >= w.readyAt - TIME_EPS;
}

export function cooldownRemaining(w: WeaponInstance, now: number): number {
  return cadenceReady(w, now) ? 0 : w.readyAt - now;
}

export function hasAmmoForShot(w: WeaponInstance): boolean {
  return w.magazine >= w.def.ammoCost;
}

/** R só é aceito com arma não cheia, reserva positiva e sem recarga em curso. */
export function canStartReload(w: WeaponInstance): boolean {
  return w.reload === 'none' && w.magazine < w.def.magazineCapacity && w.reserve > 0;
}

/** Inicia recarga; se ainda houver cadência, aguarda seu fim e só então conta reloadSeconds. */
export function startReload(w: WeaponInstance, now: number): boolean {
  if (!canStartReload(w)) return false;
  const start = Math.max(now, w.readyAt);
  w.reloadStartAt = start;
  w.reloadEndsAt = start + w.def.reloadSeconds;
  w.reload = cadenceReady(w, now) ? 'reloading' : 'waiting-cadence';
  return true;
}

/** Cancela espera/recarga sem transferência parcial e sem progresso guardado. */
export function cancelReload(w: WeaponInstance): boolean {
  if (w.reload === 'none') return false;
  w.reload = 'none';
  w.reloadStartAt = 0;
  w.reloadEndsAt = 0;
  return true;
}

/** Debita a ativação e inicia a cadência. O chamador já validou estado, cadência, munição e cano. */
export function consumeShot(w: WeaponInstance, now: number): void {
  w.magazine -= w.def.ammoCost;
  w.readyAt = now + w.def.intervalSeconds;
}

/** Avança a recarga da arma ativa. Retorna a quantidade transferida no evento único de conclusão, ou null. */
export function updateReload(w: WeaponInstance, now: number): number | null {
  if (w.reload === 'none') return null;
  if (now >= w.reloadEndsAt - TIME_EPS) return completeReload(w);
  w.reload = now >= w.reloadStartAt - TIME_EPS ? 'reloading' : 'waiting-cadence';
  return null;
}

/** Transferência atômica: min(capacidade − carregador, reserva) sai da reserva e entra no carregador. */
export function completeReload(w: WeaponInstance): number {
  const amount = Math.min(w.def.magazineCapacity - w.magazine, w.reserve);
  w.reserve -= amount;
  w.magazine += amount;
  w.reload = 'none';
  w.reloadStartAt = 0;
  w.reloadEndsAt = 0;
  return amount;
}

/** Cápsula soma cargas à reserva (nunca ao carregador). Retorna false se a reserva está cheia. */
export function addReserve(w: WeaponInstance, charges: number): boolean {
  if (w.reserve >= w.def.reserveCapacity) return false;
  w.reserve = Math.min(w.def.reserveCapacity, w.reserve + charges);
  return true;
}

export function reloadProgress(w: WeaponInstance, now: number): number {
  if (w.reload !== 'reloading' || w.def.reloadSeconds <= 0) return 0;
  return Math.min(1, Math.max(0, (now - w.reloadStartAt) / w.def.reloadSeconds));
}

/** Dano aliado: impacto × poder × físico-contra-físico × 100/(100+armadura) × vulnerabilidade × crítico. */
export function computeDamage(
  base: number,
  m: { instancePower: number; elementMultiplier: number; armor: number; phaseVulnerability: number; criticalMultiplier: number | null },
): number {
  const defense = 100 / (100 + Math.max(0, m.armor));
  return base * m.instancePower * m.elementMultiplier * defense * m.phaseVulnerability * (m.criticalMultiplier ?? 1);
}

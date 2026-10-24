// Loja do Ascensorista (spec-ciclo.md, "Cabine e comércio" / "Preços e serviços"). Funções puras.
// Preços em aritmética inteira: (1 + f/D) = (D + f)/D; compra arredonda para cima, venda para baixo.
import type { WeaponId } from '../../shared/contract';
import type { RunData } from '../config';
import { Rng } from './rng';
import { deriveSeed } from './seeds';

export type ServiceKind = 'ammo' | 'flask' | 'bandage' | 'refresh';

export interface WeaponOffer {
  offerId: string;
  /** Posição na vitrine (0 = física garantida). */
  slotIndex: number;
  definitionId: WeaponId;
  /** ID reservado da instância que a compra cria (estável no reload). */
  instanceId: string;
  price: number;
  purchased: boolean;
}

export interface ServicePrices {
  ammo: number;
  flask: number;
  bandage: number;
  refresh: number;
}

/** Oferta física garantida da vitrine (spec-ciclo.md: slot de oferta 0 = W001). */
const GUARANTEED_PHYSICAL: WeaponId = 'W001';

const ceilDiv = (a: number, b: number): number => Math.floor((a + b - 1) / b);
/** Fração decimal do JSON (0,3; 0,25; 0,1) como inteiro em centésimos. */
const pct = (x: number): number => Math.round(x * 100);

/** Preço de arma: ceil(base × (1 + f/25) × raridade + 0,25 × aprimoramentos pagos); comum = 1, aprimoramento 0. */
export function weaponPrice(run: RunData, id: WeaponId, floor: number, paidUpgrades = 0): number {
  const c = run.cabin;
  const base = (c.weaponBasePrices as Record<WeaponId, number>)[id];
  const D = c.priceFloorDivisor;
  // base × (D+f)/D × 100 + 25 × upgrades × D, tudo sobre D × 100 (raridade comum = 1).
  const num = base * (D + floor) * 100 + pct(c.weaponPaidUpgradeSurcharge) * paidUpgrades * D;
  return ceilDiv(num * pct(c.rarityFactorCommon), D * 100 * 100);
}

export function servicePrices(run: RunData, floor: number): ServicePrices {
  const c = run.cabin;
  const price = (base: number, D: number) => ceilDiv(base * (D + floor), D);
  return {
    ammo: price(c.ammoPackages.basePrice, c.ammoPackages.floorDivisor),
    flask: price(c.flasks.basePrice, c.flasks.floorDivisor),
    bandage: price(c.bandage.basePrice, c.bandage.floorDivisor),
    refresh: price(c.refresh.basePrice, c.refresh.floorDivisor),
  };
}

/**
 * Venda: comprada = floor(0,30 × pago + 0,10 × aprimoramentos pagos); encontrada = floor(0,30 × base × (1 + f/25)
 * × raridade + 0,10 × aprimoramentos pagos). Munição não altera o valor.
 */
export function salePrice(
  run: RunData,
  w: { definitionId: WeaponId; acquisitionOrigin: string; priceActuallyPaid: number | null; paidUpgradeCost: number },
  floor: number,
): number {
  const c = run.cabin;
  if (w.acquisitionOrigin === 'purchased' && w.priceActuallyPaid !== null) {
    return Math.floor((w.priceActuallyPaid * pct(c.salePaidFraction) + w.paidUpgradeCost * pct(c.salePaidUpgradeFraction)) / 100);
  }
  const base = (c.weaponBasePrices as Record<WeaponId, number>)[w.definitionId];
  const D = c.priceFloorDivisor;
  const num = base * (D + floor) * pct(c.saleFoundFraction) * pct(c.rarityFactorCommon) + w.paidUpgradeCost * pct(c.salePaidUpgradeFraction) * D * 100;
  return Math.floor(num / (D * 100 * 100));
}

/** Definições oferecidas no andar f: introdução <= f (W003 só a partir do 2). */
export function allowedDefinitions(run: RunData, floor: number): WeaponId[] {
  const intro = run.cabin.weaponIntroductions as Record<WeaponId, number>;
  return (Object.keys(intro) as WeaponId[]).filter((id) => intro[id] <= floor).sort();
}

/** RNG da visita: stream shop com visitIndex e refreshIndex (o primeiro valor da atualização 0 escolhe a dica). */
export function visitRng(run: RunData, rootSeed: number, preparingFloor: number, visitIndex: number, refreshIndex: number): Rng {
  return new Rng(deriveSeed({ contentVersion: run.persistence.contentVersion, rootSeed, floor: preparingFloor, stream: 'shop', visitIndex, refreshIndex }));
}

/**
 * Vitrine: quatro ofertas; a 0 é a física garantida (W001), as demais sorteadas uniformemente entre as definições
 * introduzidas até o andar. Duplicatas de definição são permitidas com offerIds/instanceIds distintos.
 * Na atualização 0 o primeiro valor do stream já foi usado pela dica.
 */
export function generateStock(run: RunData, rootSeed: number, preparingFloor: number, visitIndex: number, refreshIndex: number, visitId: string): WeaponOffer[] {
  const rng = visitRng(run, rootSeed, preparingFloor, visitIndex, refreshIndex);
  if (refreshIndex === 0) rng.next();
  const allowed = allowedDefinitions(run, preparingFloor);
  const out: WeaponOffer[] = [];
  for (let i = 0; i < run.cabin.stockWeaponOffers; i++) {
    // Ofertas garantidas (física) são a W001 do spec ("slot de oferta 0=W001"), sem consumir o stream.
    const guaranteed = i < run.cabin.guaranteedPhysicalOffers;
    const definitionId: WeaponId = guaranteed ? GUARANTEED_PHYSICAL : (allowed[rng.int(allowed.length)] ?? GUARANTEED_PHYSICAL);
    out.push({
      offerId: `${visitId}:r${refreshIndex}:o${i}`,
      slotIndex: i,
      definitionId,
      instanceId: `${visitId}-r${refreshIndex}-o${i}`,
      price: weaponPrice(run, definitionId, preparingFloor),
      purchased: false,
    });
  }
  return out;
}

/** Dica do próximo ambiente: índice do primeiro valor do stream shop da visita (atualização 0). */
export function hintIndex(run: RunData, rootSeed: number, preparingFloor: number, visitIndex: number): number {
  return visitRng(run, rootSeed, preparingFloor, visitIndex, 0).int(run.environment.hints.length);
}

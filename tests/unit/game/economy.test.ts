import { describe, expect, it } from 'vitest';
import type { RunSimulation } from '../../../src/game/core/run';
import { salePrice, servicePrices, weaponPrice } from '../../../src/game/core/shop';
import type { TransactionRequest } from '../../../src/shared/contract';
import { departCabin, ofType, recordEvents, runCfg, runSim, steps } from './helpers';

const run = runCfg.run!;

/** Cabine pronta para comprar: dica exibida pela UI. */
function cabin(seed = 501, coins?: number): RunSimulation {
  const sim = runSim(seed);
  const v = sim.snapshot().run!.visit!;
  expect(sim.markHintShown(v.visitId, v.hintId)).toBe(true);
  if (coins !== undefined) sim.qaSetCoins(coins);
  return sim;
}

let seq = 0;
function tx(sim: RunSimulation, body: Partial<TransactionRequest> & Pick<TransactionRequest, 'kind'>): TransactionRequest {
  const r = sim.snapshot().run!;
  return { id: `tx-${++seq}`, expectedRevision: r.revision, visitId: r.visit!.visitId, ...body };
}

describe('preços e vitrine (andar 1 e prévia do andar 2)', () => {
  it('tabela do spec: W001 47 · W002 68 · pacote 19 · frasco 26 · curativo 21 · atualização 21; andar 2: 49/71/76/20/27/22/22', () => {
    expect([weaponPrice(run, 'W001', 1), weaponPrice(run, 'W002', 1)]).toEqual([47, 68]);
    expect(servicePrices(run, 1)).toEqual({ ammo: 19, flask: 26, bandage: 21, refresh: 21 });
    expect([weaponPrice(run, 'W001', 2), weaponPrice(run, 'W002', 2), weaponPrice(run, 'W003', 2)]).toEqual([49, 71, 76]);
    expect(servicePrices(run, 2)).toEqual({ ammo: 20, flask: 27, bandage: 22, refresh: 22 });
  });

  it('venda: comprada floor(30% do pago); encontrada floor(30% × base × (1 + f/25)); munição não conta', () => {
    expect(salePrice(run, { definitionId: 'W001', acquisitionOrigin: 'purchased', priceActuallyPaid: 47, paidUpgradeCost: 0 }, 1)).toBe(14);
    expect(salePrice(run, { definitionId: 'W002', acquisitionOrigin: 'purchased', priceActuallyPaid: 68, paidUpgradeCost: 0 }, 1)).toBe(20);
    expect(salePrice(run, { definitionId: 'W001', acquisitionOrigin: 'found', priceActuallyPaid: null, paidUpgradeCost: 0 }, 1)).toBe(14);
    expect(salePrice(run, { definitionId: 'W002', acquisitionOrigin: 'found', priceActuallyPaid: null, paidUpgradeCost: 0 }, 1)).toBe(20);
    expect(salePrice(run, { definitionId: 'W003', acquisitionOrigin: 'found', priceActuallyPaid: null, paidUpgradeCost: 0 }, 2)).toBe(22);
  });

  it('visita: quatro ofertas, 0 = W001, sem W003 no andar 1, IDs estáveis e iguais para a mesma seed', () => {
    for (let seed = 0; seed < 40; seed++) {
      const v = runSim(seed).snapshot().run!.visit!;
      expect(v.offers).toHaveLength(run.cabin.stockWeaponOffers);
      expect(v.offers[0]?.definitionId).toBe('W001');
      expect(v.offers.every((o) => o.definitionId !== 'W003')).toBe(true);
      expect(v.offers.map((o) => o.offerId)).toEqual([0, 1, 2, 3].map((i) => `${v.visitId}:r0:o${i}`));
      expect(v.services.ammo).toMatchObject({ price: 19, remaining: 2 });
      expect(v.hintShown).toBe(false);
      const again = runSim(seed).snapshot().run!.visit!;
      expect(again.offers.map((o) => [o.definitionId, o.price])).toEqual(v.offers.map((o) => [o.definitionId, o.price]));
      expect(again.hintId).toBe(v.hintId);
    }
  });
});

describe('transações da cabine', () => {
  it('compra só depois da previsão (hint-not-shown sem débito); depois entra no menor espaço vazio e equipa', () => {
    const sim = runSim(502);
    const ev = recordEvents(sim);
    const v = sim.snapshot().run!.visit!;
    const offer = v.offers[0]!;
    expect(v.offers[0]?.blockedReason).toBe('hint-not-shown');
    const r0 = sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId }));
    expect(r0).toMatchObject({ status: 'rejected', reason: 'hint-not-shown' });
    expect(sim.snapshot().run!.coins).toBe(40);
    sim.markHintShown(v.visitId, v.hintId);
    sim.qaSetCoins(100);
    const r1 = sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId }));
    expect(r1).toMatchObject({ status: 'committed', appliedRevision: 1, revision: 1 });
    const s = sim.snapshot();
    expect(s.run!.coins).toBe(100 - offer.price);
    expect(s.slots[1]?.instanceId).toBe(offer.instanceId);
    expect(s.player.activeWeaponSlot).toBe(1);
    expect(s.slots[1]).toMatchObject({ magazine: 12, reserve: 0 });
    expect(s.run!.visit!.offers[0]?.purchased).toBe(true);
    expect(s.run!.visit!.sellQuotes.find((q) => q.slot === 1)).toMatchObject({ origin: 'purchased', pricePaid: offer.price, value: Math.floor(offer.price * 0.3) });
    expect(ofType(ev, 'transactionCommitted')).toHaveLength(1);
    expect(ofType(ev, 'transactionRejected').map((e) => e.reason)).toEqual(['hint-not-shown']);
    // Mesma oferta de novo: indisponível.
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId })).reason).toBe('offer-unavailable');
  });

  it('transação repetida com o mesmo ID não aplica duas vezes; mesmo ID com outro corpo é recusado; revisão antiga é recusada', () => {
    const sim = cabin(503, 200);
    const req = tx(sim, { kind: 'buy-ammo' });
    const a = sim.applyTransaction(req);
    const b = sim.applyTransaction(req);
    expect(a.status).toBe('committed');
    expect(b).toMatchObject({ status: 'committed', repeated: true, appliedRevision: a.appliedRevision, revision: 1 });
    const s = sim.snapshot();
    expect(s.run!.coins).toBe(200 - 19);
    expect(s.slots[0]?.reserve).toBe(48 + 18);
    expect(s.run!.visit!.services.ammo.remaining).toBe(1);
    expect(sim.applyTransaction({ ...req, kind: 'buy-flask' }).reason).toBe('id-conflict');
    // A UI ainda com a revisão 0: recusada sem débito.
    const stale = sim.applyTransaction({ ...tx(sim, { kind: 'buy-ammo' }), expectedRevision: 0 });
    expect(stale.reason).toBe('stale-revision');
    expect(sim.snapshot().run!.coins).toBe(200 - 19);
  });

  it('compra com inventário cheio: sem espaço escolhido não debita nem retém; com espaço a antiga vai ao chão da cabine e pode ser recolhida', () => {
    const sim = cabin(504, 300);
    const offers = () => sim.snapshot().run!.visit!.offers;
    sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offers()[1]!.offerId }));
    sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offers()[2]!.offerId }));
    const before = sim.snapshot();
    expect(before.slots.every((w) => w !== null)).toBe(true);
    const offer = offers()[3]!;
    expect(offer.blockedReason).toBe('replace-slot-required');
    const noSlot = sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId }));
    expect(noSlot.reason).toBe('replace-slot-required');
    expect(sim.snapshot().run!.coins).toBe(before.run!.coins);
    expect(sim.snapshot().run!.visit!.offers[3]?.purchased).toBe(false);
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId, replaceSlot: 7 })).reason).toBe('invalid-slot');
    const old = before.slots[0]!;
    const ok = sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId, replaceSlot: 0 }));
    expect(ok.status).toBe('committed');
    expect(ok.effects).toMatchObject({ coinsDelta: -offer.price, discardedInstanceIds: [old.instanceId], equippedSlot: 0 });
    const s = sim.snapshot();
    expect(s.run!.coins).toBe(before.run!.coins - offer.price);
    expect(s.slots[0]?.instanceId).toBe(offer.instanceId);
    expect(s.run!.visit!.discardedWeaponIds).toEqual([old.instanceId]);
    const floor = s.groundWeapons.find((g) => g.instanceId === old.instanceId);
    expect(floor?.roomId).toBe('CABINE');
    expect(floor?.magazine).toBe(old.magazine);
    // Não se vende arma do chão (D-022): venda só de espaço; recolher é grátis (troca com a do espaço 2).
    expect(sim.applyTransaction(tx(sim, { kind: 'sell-weapon', slot: 9, instanceId: old.instanceId })).reason).toBe('invalid-slot');
    const coins = sim.snapshot().run!.coins;
    const back = sim.applyTransaction(tx(sim, { kind: 'pickup-discard', pickupId: floor!.pickupId, replaceSlot: 2 }));
    expect(back.status).toBe('committed');
    const s2 = sim.snapshot();
    expect(s2.run!.coins).toBe(coins);
    expect(s2.slots[2]?.instanceId).toBe(old.instanceId);
    expect(s2.groundWeapons.filter((g) => g.roomId === 'CABINE')).toHaveLength(1);
    // Sair da cabine descarta o que ficou no chão.
    departCabin(sim);
    expect(sim.snapshot().groundWeapons.filter((g) => g.roomId === 'CABINE')).toHaveLength(0);
  });

  it('venda segue a fórmula, remove a instância de vez e compacta os espaços; a última pode ser vendida com aviso', () => {
    const sim = cabin(505, 200);
    const offer = sim.snapshot().run!.visit!.offers[0]!;
    sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId }));
    const start = sim.snapshot().slots[0]!;
    const coins = sim.snapshot().run!.coins;
    const sold = sim.applyTransaction(tx(sim, { kind: 'sell-weapon', slot: 0, instanceId: start.instanceId }));
    // Arma inicial é encontrada: floor(0,3 × 45 × 26/25) = 14.
    expect(sold.effects?.coinsDelta).toBe(14);
    let s = sim.snapshot();
    expect(s.run!.coins).toBe(coins + 14);
    expect(s.slots.map((w) => w?.instanceId ?? null)).toEqual([offer.instanceId, null, null]);
    expect(s.player.activeWeaponSlot).toBe(0);
    const again = sim.applyTransaction(tx(sim, { kind: 'sell-weapon', slot: 0, instanceId: start.instanceId }));
    expect(again.reason).toBe('invalid-slot');
    const last = sim.applyTransaction(tx(sim, { kind: 'sell-weapon', slot: 0, instanceId: offer.instanceId }));
    expect(last.effects?.coinsDelta).toBe(Math.floor(offer.price * 0.3));
    s = sim.snapshot();
    expect(s.slots).toEqual([null, null, null]);
    expect(s.run!.visit!.departureWarnings.map((w) => w.kind)).toContain('no-weapon');
    // Sem arma: R e Q não quebram; a porta continua abrindo (aviso não trava a tentativa).
    sim.queueAction('reload');
    steps(sim, 2);
    departCabin(sim);
    expect(sim.snapshot().run!.flowState).toBe('EXPLORACAO');
    steps(sim, 120);
  });

  it('serviços finitos: pacote de 18 só com espaço inteiro (nada cobrado), frasco até 3, curativo 35 sem passar do máximo, uma atualização', () => {
    const sim = cabin(506, 500);
    sim.setWeaponAmmo(0, 12, 120 - 17);
    const full = sim.applyTransaction(tx(sim, { kind: 'buy-ammo' }));
    expect(full.reason).toBe('reserve-space');
    expect(sim.snapshot().run!.coins).toBe(500);
    sim.setWeaponAmmo(0, 12, 0);
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-ammo' })).status).toBe('committed');
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-ammo' })).status).toBe('committed');
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-ammo' })).reason).toBe('no-uses-left');
    expect(sim.snapshot().slots[0]?.reserve).toBe(36);
    // Frasco: começa com 2 de 3.
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-flask' })).status).toBe('committed');
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-flask' })).reason).toBe('flasks-full');
    // Curativo: vida cheia recusa sem cobrar nem gastar o uso.
    expect(sim.applyTransaction(tx(sim, { kind: 'bandage' })).reason).toBe('full-health');
    sim.setPlayerHealth(80);
    const b = sim.applyTransaction(tx(sim, { kind: 'bandage' }));
    expect(b.effects?.health).toBe(20);
    expect(sim.snapshot().player.health).toBe(100);
    sim.setPlayerHealth(50);
    expect(sim.applyTransaction(tx(sim, { kind: 'bandage' })).reason).toBe('no-uses-left');
    // Atualização: só armas, novos IDs; consumíveis e usos não voltam.
    const before = sim.snapshot().run!.visit!;
    const rf = sim.applyTransaction(tx(sim, { kind: 'refresh' }));
    expect(rf.status).toBe('committed');
    const after = sim.snapshot().run!.visit!;
    expect(after.refreshIndex).toBe(1);
    expect(after.offers.map((o) => o.offerId)).toEqual([0, 1, 2, 3].map((i) => `${after.visitId}:r1:o${i}`));
    expect(after.offers[0]?.definitionId).toBe('W001');
    expect(after.services.ammo.remaining).toBe(before.services.ammo.remaining);
    expect(after.services.flask.remaining).toBe(before.services.flask.remaining);
    expect(sim.applyTransaction(tx(sim, { kind: 'refresh' })).reason).toBe('no-uses-left');
    expect(sim.snapshot().run!.revision).toBe(5);
  });

  it('saldo insuficiente, fora da cabine e visita errada são recusados sem efeito', () => {
    const sim = cabin(507, 10);
    const offer = sim.snapshot().run!.visit!.offers[0]!;
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: offer.offerId })).reason).toBe('insufficient-coins');
    expect(sim.applyTransaction({ ...tx(sim, { kind: 'buy-flask' }), visitId: 'outra' }).reason).toBe('visit-mismatch');
    expect(sim.applyTransaction({ id: '', kind: 'buy-flask', expectedRevision: 0, visitId: 'x' }).reason).toBe('invalid-request');
    const visitId = sim.snapshot().run!.visit!.visitId;
    departCabin(sim);
    expect(sim.applyTransaction({ id: 'fora', kind: 'buy-flask', expectedRevision: 0, visitId }).reason).toBe('state');
    expect(sim.snapshot().run!.coins).toBe(10);
  });

  it('prévia do andar 2: compra e venda desativadas; ledger registra recompensa, liquidação e fim da fatia uma vez', () => {
    const sim = runSim(508);
    sim.qaGoToState('CABINE');
    sim.qaGoToState('EXPLORACAO');
    sim.qaGoToState('SAQUE');
    sim.qaGoToState('CABINE');
    const r = sim.snapshot().run!;
    expect(r.visit?.readOnly).toBe(true);
    const v = r.visit!;
    expect(sim.markHintShown(v.visitId, v.hintId)).toBe(true);
    expect(sim.applyTransaction(tx(sim, { kind: 'buy-weapon', offerId: v.offers[0]!.offerId })).reason).toBe('preview-readonly');
    expect(sim.applyTransaction(tx(sim, { kind: 'sell-weapon', slot: 0, instanceId: sim.snapshot().slots[0]!.instanceId })).reason).toBe('preview-readonly');
    expect(v.offers.some((o) => o.price === 49 && o.definitionId === 'W001')).toBe(true);
    const kinds = () => (sim.serializeRun()!.payload.transactions as Array<{ kind: string }>).map((t) => t.kind);
    expect(kinds()).toEqual(['reward', 'return-settlement']);
    sim.qaGoToState('FIM_FATIA');
    expect(kinds()).toEqual(['reward', 'return-settlement', 'finish-slice']);
    expect(sim.snapshot().run!.revision).toBe(3);
  });
});

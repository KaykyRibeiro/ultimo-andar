/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { bootCycle, state, cabinTab, readyClick, continueSaved, save, go } from './cycle-helpers';

test('T21 U43/U56: menu vazio, nova tentativa por teclado, reload e Continuar com foco', async ({ page }) => {
  await bootCycle(page, { start: false });
  const menu = page.locator('[data-hud="menu"]');
  await expect(menu).toHaveAttribute('data-run-kind', 'none');
  await expect(menu.locator('[data-hud="menu-item"]')).toHaveCount(3);
  await expect(menu.locator('[data-action="new-run"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-hud="cabin"]')).toBeVisible();
  const before = await state(page);
  await continueSaved(page, false);
  expect((await state(page)).run?.runId).toBe(before.run?.runId);
  expect((await state(page)).phase).toBe('paused');
  await expect(page.locator('[data-hud="restored-continue"]')).toBeFocused();
  await readyClick(page, 'restored-continue');
  await expect(page.locator('[data-hud="cabin"]')).toBeVisible();
});

test('T21a: preços e revendas arredondam corretamente; munição não aumenta venda', async ({ page }, info) => {
  await bootCycle(page);
  const rows = await page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands, rows = [];
    for (const seed of [1, 42, 501, 707001]) {
      c.newRun(seed); c.setManualStepping(true); c.resume(); c.setCoins(1000);
      const r = h.getState().run!, v = r.visit!; c.markHintShown(v.visitId, v.hintId);
      const bought = [];
      for (const definition of ['W001', 'W002']) {
        const s = h.getState(), run = s.run!, offer = run.visit!.offers.find(o => o.definitionId === definition && !o.purchased);
        if (!offer) continue;
        const result = c.applyTransaction({ id: `formula-${seed}-${definition}`, kind: 'buy-weapon', expectedRevision: run.revision, visitId: v.visitId, offerId: offer.offerId });
        const after = h.getState(), quote = after.run!.visit!.sellQuotes.find(q => q.instanceId === offer.instanceId)!;
        c.setWeaponAmmo(quote.slot, 0, 0);
        const emptyValue = h.getState().run!.visit!.sellQuotes.find(q => q.instanceId === offer.instanceId)!.value;
        bought.push({ definition, result: result.status, price: offer.price, value: quote.value, emptyValue, origin: quote.origin, paid: quote.pricePaid });
      }
      rows.push({ seed, bought, services: v.services, initialSale: v.sellQuotes.find(q => q.slot === 0)?.value });
    }
    return rows;
  });
  const definitions = new Set<string>();
  for (const row of rows) {
    expect(row.initialSale).toBe(14);
    expect(row.services.ammo.price).toBe(19); expect(row.services.flask.price).toBe(26);
    expect(row.services.bandage.price).toBe(21); expect(row.services.refresh.price).toBe(21);
    for (const bought of row.bought) {
      definitions.add(bought.definition); expect(bought.result).toBe('committed');
      expect(bought.price).toBe(bought.definition === 'W001' ? 47 : 68);
      expect(bought.value).toBe(bought.definition === 'W001' ? 14 : 20);
      expect(bought.emptyValue).toBe(bought.value); expect(bought.paid).toBe(bought.price); expect(bought.origin).toBe('purchased');
    }
  }
  expect([...definitions].sort()).toEqual(['W001', 'W002']);
  await info.attach('formulas-arredondamento.json', { body: JSON.stringify(rows), contentType: 'application/json' });
});

test('T21a: pacote exige 18 espaços exatos na reserva e preserva carregador', async ({ page }) => {
  await bootCycle(page);
  const r = await page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands, before = h.getState().run!;
    c.setWeaponAmmo(0, 3, 103);
    const rejected = c.applyTransaction({ id: 'espaco-17', kind: 'buy-ammo', expectedRevision: before.revision, visitId: before.visit!.visitId });
    const blocked = h.getState(); c.setWeaponAmmo(0, 3, 102);
    const accepted = c.applyTransaction({ id: 'espaco-18', kind: 'buy-ammo', expectedRevision: before.revision, visitId: before.visit!.visitId });
    return { rejected, blocked, accepted, after: h.getState() };
  });
  expect(r.rejected).toMatchObject({ status: 'rejected', reason: 'reserve-space' });
  expect(r.blocked.run?.coins).toBe(40); expect(r.blocked.run?.revision).toBe(0);
  expect(r.accepted.status).toBe('committed');
  expect(r.after.weapons[0]).toMatchObject({ magazine: 3, reserve: 120 });
  expect(r.after.run?.coins).toBe(21); expect(r.after.run?.visit?.services.ammo.remaining).toBe(1);
});

test('T21a D-022: abandonar viva grava histórico uma vez, exclui recorde e não herda recursos', async ({ page }, info) => {
  await bootCycle(page); await go(page, 'EXPLORACAO');
  const old = await page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands;
    c.goToRoom('R1'); c.setWavesEnabled(false);
    const id = c.spawnEnemy(500, 80, { frozen: true }); if (id === null) throw new Error('inimigo de fixture recusado');
    c.killEnemy(id); c.setCoins(123); c.setWeaponAmmo(0, 3, 4); return h.getState();
  });
  expect(old.run!.score.total).toBeGreaterThan(0); await save(page);
  await page.goto('/?stage=3&autopause=0'); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'live');
  await page.locator('[data-hud="menu-item"][data-action="new-run"]').click();
  await expect(page.locator('[data-hud="new-run-cancel"]')).toBeFocused(); await readyClick(page, 'new-run-confirm');
  await expect(page.locator('[data-hud="cabin"]')).toBeVisible();
  const fresh = await state(page); expect(fresh.run?.runId).not.toBe(old.run?.runId);
  expect(fresh.run?.coins).toBe(40); expect(fresh.player.health).toBe(100);
  expect(fresh.weapons[0]).toMatchObject({ magazine: 12, reserve: 48 });
  await save(page); await continueSaved(page);
  const read = await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.read());
  const abandoned = read.profile.recentRuns.filter((r: any) => r.runId === old.run?.runId);
  expect(abandoned).toHaveLength(1); expect(abandoned[0]).toMatchObject({ status: 'abandoned', score: old.run!.score.total });
  expect(Object.values(read.profile.recordsByModeAndVersion).some((r: any) => r.bestRunId === old.run?.runId)).toBe(false);
  expect((await state(page)).run?.runId).toBe(fresh.run?.runId);
  await info.attach('abandono-d022.json', { body: JSON.stringify({ oldRunId: old.run!.runId, newRunId: fresh.run!.runId, abandoned, records: read.profile.recordsByModeAndVersion }), contentType: 'application/json' });
});

test('T21a: cabine do andar 2 é prévia sem compra/venda, inclusive após reload', async ({ page }) => {
  await bootCycle(page); await go(page, 'SAQUE');
  await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.goToState('CABINE'); c.resume(); c.setCoins(1000); });
  await expect(page.locator('[data-hud="cabin"]')).toHaveAttribute('data-preview', 'true'); await readyClick(page, 'slice-view');
  await cabinTab(page, 'buy'); await expect(page.locator('[data-hud="offer"]:visible').first()).toContainText('PRÉVIA');
  const r = await page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands, before = h.getState(), run = before.run!, v = run.visit!;
    const requests = [
      { id: 'previa-buy', kind: 'buy-weapon' as const, offerId: v.offers[0]!.offerId },
      { id: 'previa-sell', kind: 'sell-weapon' as const, slot: 0, instanceId: before.weapons[0]!.instanceId },
      { id: 'previa-ammo', kind: 'buy-ammo' as const },
      { id: 'previa-refresh', kind: 'refresh' as const },
    ];
    const results = requests.map(req => c.applyTransaction({ ...req, expectedRevision: run.revision, visitId: v.visitId }));
    return { before, results, after: h.getState() };
  });
  for (const result of r.results) expect(result).toMatchObject({ status: 'rejected', reason: 'preview-readonly' });
  expect(r.after.run?.coins).toBe(1000); expect(r.after.run?.revision).toBe(r.before.run?.revision);
  expect(r.after.weapons).toEqual(r.before.weapons);
  for (const offer of r.after.run!.visit!.offers) expect(offer.price).toBe({ W001: 49, W002: 71, W003: 76 }[offer.definitionId]);
  await cabinTab(page, 'sell'); await expect(page.locator('[data-hud="sell-row"]:visible')).toHaveAttribute('aria-disabled', 'true');
  await save(page); await continueSaved(page); await readyClick(page, 'slice-view');
  const restored = await state(page);
  expect(restored.run?.visit?.readOnly).toBe(true); expect(restored.run?.visit?.visitId).toBe(r.before.run?.visit?.visitId);
  expect(restored.run?.visit?.offers).toEqual(r.before.run?.visit?.offers); expect(restored.run?.coins).toBe(1000);
});

test.describe('T21 — cabine, comércio e ACK', () => {
  test.beforeEach(async ({ page }, info) => {
    test.setTimeout(60_000);
    await bootCycle(page, { clock: info.title.startsWith('U51/') });
  });

  test('U45/U46/U48: pista antes da compra, preços, abas e três espaços sempre visíveis', async ({ page }) => {
    const rejected = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.newRun(501); c.setManualStepping(true); c.resume();
      const r = h.getState().run!, v = r.visit!;
      return c.applyTransaction({ id: 'antes-da-pista', kind: 'buy-ammo', expectedRevision: r.revision, visitId: v.visitId });
    });
    expect(rejected).toMatchObject({ status: 'rejected', reason: 'hint-not-shown' });
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.visit?.hintShown)).toBe(true);
    await expect(page.locator('[data-hud="hint"]:visible')).toHaveAttribute('data-shown', 'true');
    for (const tab of ['prepare', 'buy', 'sell'] as const) {
      await cabinTab(page, tab);
      await expect(page.locator('[data-hud="coins"]')).toBeVisible();
      for (let slot = 1; slot <= 3; slot++) await expect(page.locator(`[data-hud="weapon-${slot}"]`)).toBeVisible();
    }
    await cabinTab(page, 'buy');
    const offer = page.locator('[data-hud="offer"]:visible').first();
    await expect(offer).toContainText('47'); await expect(offer).toContainText('faltam 7');
    await offer.click({ force: true }); await expect(page.locator('[data-hud="confirm-dialog"]')).not.toBeVisible();
    await page.locator('[data-hud="service"][data-kind="ammo"]:visible').click();
    await expect(page.locator('[data-hud="confirm-dialog"]')).toContainText('19');
    expect((await state(page)).run?.coins).toBe(40);
  });

  test('U47: comprar/vender e reload mantêm revisão, ofertas, pista e usos', async ({ page }) => {
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setCoins(1000));
    await cabinTab(page, 'buy');
    const id = await page.locator('[data-hud="offer"]:visible').first().getAttribute('data-offer-id');
    await page.locator('[data-hud="offer"]:visible').first().click(); await readyClick(page, 'confirm-buy');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.revision)).toBe(1);
    const bought = await state(page);
    expect(bought.run?.coins).toBe(953); expect(bought.weapons[1]).toMatchObject({ magazine: 12, reserve: 0 });
    // Origem e preço pago não estão no WeaponView; o balcão os publica em visit.sellQuotes (T21b).
    expect(bought.run?.visit?.sellQuotes.find(q => q.slot === 1)).toMatchObject({ origin: 'purchased', pricePaid: 47, value: 14 });
    await cabinTab(page, 'sell');
    await page.locator('[data-hud="sell-row"][data-slot="1"]:visible').click();
    await expect(page.locator('[data-hud="sell-cancel"]')).toBeFocused(); await readyClick(page, 'sell-confirm');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.revision)).toBe(2);
    const sold = await state(page); expect(sold.run?.coins).toBe(967); expect(sold.weapons).toHaveLength(1);
    await save(page); await continueSaved(page);
    const after = await state(page);
    expect(after.run?.visit?.visitId).toBe(sold.run?.visit?.visitId);
    expect(after.run?.visit?.hintId).toBe(sold.run?.visit?.hintId);
    expect(after.run?.visit?.offers).toEqual(sold.run?.visit?.offers);
    expect(after.run?.visit?.offers.find(o => o.offerId === id)?.purchased).toBe(true);
    expect(after.run?.revision).toBe(2); expect(after.run?.coins).toBe(967);
  });

  test('idempotência de txId e revisão: repetir não cobra, conflito e revisão velha são recusados', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands, s = h.getState().run!;
      const req = { id: 'tx-unica', kind: 'buy-ammo' as const, expectedRevision: s.revision, visitId: s.visit!.visitId };
      const first = c.applyTransaction(req), second = c.applyTransaction(req);
      const conflict = c.applyTransaction({ ...req, kind: 'buy-flask' });
      const stale = c.applyTransaction({ ...req, id: 'tx-antiga' });
      return { first, second, conflict, stale, state: h.getState() };
    });
    expect(r.first).toMatchObject({ status: 'committed', repeated: false, revision: 1 });
    expect(r.second).toMatchObject({ status: 'committed', repeated: true, revision: 1 });
    expect(r.conflict.reason).toBe('id-conflict'); expect(r.stale.reason).toBe('stale-revision');
    expect(r.state.run?.coins).toBe(21); expect(r.state.weapons[0]?.reserve).toBe(66);
    expect(r.state.run?.visit?.services.ammo.remaining).toBe(1);
    await save(page); await continueSaved(page);
    expect((await state(page)).run?.revision).toBe(1); expect((await state(page)).run?.coins).toBe(21);
    const replay = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, r = h.getState().run!;
      const result = h.commands.applyTransaction({ id: 'tx-unica', kind: 'buy-ammo', expectedRevision: 0, visitId: r.visit!.visitId });
      return { result, state: h.getState() };
    });
    expect(replay.result).toMatchObject({ status: 'committed', repeated: true, revision: 1 });
    expect(replay.state.run?.coins).toBe(21); expect(replay.state.weapons[0]?.reserve).toBe(66);
    expect(replay.state.run?.visit?.services.ammo.remaining).toBe(1);
  });

  test('U50: inventário cheio só debita na confirmação, antiga fica no chão e cancelamento é neutro', async ({ page }) => {
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setCoins(1000));
    await cabinTab(page, 'buy');
    for (let i = 0; i < 2; i++) {
      await page.locator('[data-hud="offer"][data-state="available"]:visible').first().click(); await readyClick(page, 'confirm-buy');
      await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().weapons.length)).toBe(i + 2);
    }
    const before = await state(page);
    const offer = before.run!.visit!.offers.find(o => !o.purchased)!;
    await page.locator(`[data-hud="offer"][data-offer-id="${offer.offerId}"]:visible`).click();
    await expect(page.locator('[data-hud="replace-option"][aria-checked="true"]')).toHaveCount(0);
    await expect(page.locator('[data-hud="replace-confirm"]')).toHaveAttribute('aria-disabled', 'true');
    expect((await state(page)).run?.coins).toBe(before.run?.coins);
    await readyClick(page, 'replace-cancel'); expect((await state(page)).run?.revision).toBe(before.run?.revision);
    await page.locator(`[data-hud="offer"][data-offer-id="${offer.offerId}"]:visible`).click();
    await page.locator('[data-hud="replace-option"][data-slot="0"]').click(); await readyClick(page, 'replace-confirm');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.revision)).toBe(before.run!.revision + 1);
    const after = await state(page);
    expect(after.run?.coins).toBe(before.run!.coins - offer.price);
    expect(after.weapons[0]?.instanceId).toBe(offer.instanceId);
    expect(after.groundWeapons.find(w => w.instanceId === before.weapons[0]!.instanceId)).toMatchObject({ magazine: 12, reserve: 48 });
    await cabinTab(page, 'prepare'); await expect(page.locator('[data-hud="cabin-floor"]:visible')).toHaveCount(1);
  });

  test('U51/U52/U54: Enter imediato cancela venda; última arma pode ser vendida; aviso não bloqueia porta', async ({ page }) => {
    await cabinTab(page, 'sell'); await page.locator('[data-hud="sell-row"]:visible').click();
    await expect(page.locator('[data-hud="sell-cancel"]')).toBeFocused();
    await expect(page.locator('[data-hud="sell-confirm"]')).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter'); await expect(page.locator('[data-hud="confirm-dialog"]')).not.toBeVisible();
    expect((await state(page)).weapons).toHaveLength(1);
    await page.locator('[data-hud="sell-row"]:visible').click();
    await expect(page.locator('[data-hud="confirm-dialog"]')).toContainText('Você ficará sem nenhuma');
    // A trava de 600 ms atualiza aria-disabled no timeout de 605 ms do diálogo.
    await page.clock.runFor(650);
    await readyClick(page, 'sell-confirm');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().weapons.length)).toBe(0);
    expect((await state(page)).run?.coins).toBe(54);
    await page.clock.runFor(32);
    await cabinTab(page, 'prepare'); await readyClick(page, 'cabin-door');
    await expect(page.locator('[data-hud="departure-summary"]')).toContainText('nenhuma');
    await expect(page.locator('[data-hud="departure-warning"]:visible')).toContainText(/sem arma/i);
    await page.clock.runFor(450);
    await readyClick(page, 'depart-confirm'); await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(3));
    expect((await state(page)).run?.flowState).toBe('EXPLORACAO');
  });

  test('serviços finitos e U53: pacote não cabe, refresh não renova consumíveis nem pode repetir', async ({ page }) => {
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setCoins(1000); c.setWeaponAmmo(0, 12, 110); });
    await cabinTab(page, 'buy');
    const ammo = page.locator('[data-hud="service"][data-kind="ammo"]:visible');
    await expect(ammo).toHaveAttribute('aria-disabled', 'true'); await ammo.click({ force: true });
    expect((await state(page)).run?.coins).toBe(1000);
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setWeaponAmmo(0, 12, 0));
    for (let i = 0; i < 2; i++) { await ammo.click(); await readyClick(page, 'confirm-service'); await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.visit?.services.ammo.remaining)).toBe(1 - i); }
    const before = await state(page);
    await page.locator('[data-hud="service"][data-kind="refresh"]:visible').click(); await readyClick(page, 'confirm-service');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.visit?.refreshIndex)).toBe(1);
    const after = await state(page);
    expect(after.run?.visit?.services.ammo.remaining).toBe(0);
    expect(after.run?.visit?.offers.map(o => o.offerId)).not.toEqual(before.run?.visit?.offers.map(o => o.offerId));
    expect(after.run?.coins).toBe(941);
    await expect(page.locator('[data-hud="service"][data-kind="refresh"]:visible')).toHaveAttribute('aria-disabled', 'true');
    await save(page); await continueSaved(page); await cabinTab(page, 'buy');
    const restored = await state(page);
    expect(restored.run?.revision).toBe(after.run?.revision); expect(restored.run?.coins).toBe(941);
    expect(restored.run?.visit).toEqual(after.run?.visit);
    await page.locator('[data-hud="service"][data-kind="refresh"]:visible').click({ force: true });
    expect((await state(page)).run?.revision).toBe(after.run?.revision);
  });

  test('U49: ACK atrasado congela saldo visível/estoque; só publica conclusão depois de salvar', async ({ page }) => {
    await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.setWriteDelay(3000));
    await cabinTab(page, 'buy'); await page.locator('[data-hud="service"][data-kind="ammo"]:visible').click(); await readyClick(page, 'confirm-service');
    await expect(page.locator('[data-hud="service"][data-kind="ammo"]:visible')).toHaveAttribute('data-state', 'pending');
    await expect(page.locator('[data-hud="coins"]')).toHaveAttribute('data-balance', '40');
    const pending = await page.evaluate(() => ({ status: (window as any).__ULTIMO_ANDAR_PERSIST__.status(), stored: JSON.parse(localStorage.getItem('ultimoAndar.run.v1')!) }));
    expect(pending.status.pendingTx).not.toBeNull(); expect(pending.stored.payload.coins).toBe(40);
    await expect(page.locator('[data-hud="toast"]')).not.toContainText('✓');
    await expect.poll(() => page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.status().pendingTx), { timeout: 10_000 }).toBeNull();
    await expect(page.locator('[data-hud="coins"]')).toHaveAttribute('data-balance', '21');
    await expect(page.locator('[data-hud="toast"]')).toContainText('✓');
  });

  test('U66: quota durante compra reverte sem débito; retry usa o mesmo txId', async ({ page }) => {
    await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.failNextWrites('quota', 1));
    await cabinTab(page, 'buy'); await page.locator('[data-hud="service"][data-kind="ammo"]:visible').click(); await readyClick(page, 'confirm-service');
    await expect(page.locator('[data-hud="save-failure"]')).toBeVisible();
    await expect(page.locator('[data-hud="save-failure"]')).toHaveAttribute('data-code', 'quota');
    const failed = await page.evaluate(() => ({ state: window.__ULTIMO_ANDAR__!.getState(), persist: (window as any).__ULTIMO_ANDAR_PERSIST__.status(), txs: window.__ULTIMO_ANDAR__!.getEvents().events.filter(e => e.type === 'transactionCommitted') }));
    expect(failed.state.run?.coins).toBe(40); expect(failed.state.run?.revision).toBe(0);
    const txId = failed.txs.at(-1)?.txId;
    await readyClick(page, 'save-retry');
    await expect(page.locator('[data-hud="save-failure"]')).not.toBeVisible();
    const result = await page.evaluate(() => ({ state: window.__ULTIMO_ANDAR__!.getState(), txs: window.__ULTIMO_ANDAR__!.getEvents().events.filter(e => e.type === 'transactionCommitted') }));
    expect(result.state.run?.coins).toBe(21); expect(result.state.run?.revision).toBe(1);
    expect(new Set(result.txs.map(e => e.txId)).size).toBe(1); expect(result.txs.at(-1)?.txId).toBe(txId);
  });
});

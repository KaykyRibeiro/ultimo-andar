/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { bootCycle, state, go, readyClick, save, continueSaved, cabinTab, signEnvelope } from './cycle-helpers';

for (const mode of ['combate', 'A', 'B', 'transição', 'SAQUE'] as const) {
  test(`T21 U67: reload durante ${mode} conserva atores, vida, munição, pickups e timers`, async ({ page }, info) => {
    test.setTimeout(60_000); await bootCycle(page);
    await go(page, mode === 'combate' ? 'EXPLORACAO' : mode === 'SAQUE' ? 'SAQUE' : 'BOSS');
    const before = await page.evaluate(mode => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      if (mode === 'combate') { c.goToRoom('R1'); c.setWavesEnabled(false); c.spawnEnemy(500, 80, { frozen: true }); }
      if (mode === 'A' || mode === 'B' || mode === 'transição') {
        if (mode === 'transição') c.setBossHealth(240);
        const wanted = mode === 'A' ? 'PREPARE_A' : mode === 'B' ? 'PREPARE_B' : 'PHASE_TRANSITION';
        for (let i = 0; i < 3600 && h.getState().run!.boss!.state !== wanted; i++) c.step();
        if (h.getState().run!.boss!.state !== wanted) throw new Error(`sem estado ${wanted}`);
      }
      c.setPlayerHealth(42); c.setWeaponAmmo(0, 3, 7); c.spawnCapsule(500, 130);
      return h.getState();
    }, mode);
    await save(page); await continueSaved(page, false);
    const restored = await state(page);
    expect(restored.phase).toBe('paused'); expect(restored.player.health).toBe(42);
    expect(restored.run?.runId).toBe(before.run?.runId); expect(restored.run?.flowState).toBe(before.run?.flowState);
    expect(restored.run?.activeRoomId).toBe(before.run?.activeRoomId);
    expect(restored.player.x).toBe(before.player.x); expect(restored.player.y).toBe(before.player.y);
    expect(restored.weapons).toEqual(before.weapons); expect(restored.enemies).toEqual(before.enemies);
    expect(restored.run?.boss).toEqual(before.run?.boss); expect(restored.projectiles).toEqual(before.projectiles);
    expect(restored.capsules).toEqual(before.capsules); expect(restored.run?.rewardIds).toEqual(before.run?.rewardIds);
    expect(restored.interaction.comparison).toBeNull(); expect(restored.interaction.held).toBe(false);
    if (mode === 'SAQUE') {
      await readyClick(page, 'restored-continue');
      const resumed = await page.evaluate(() => {
        const h = window.__ULTIMO_ANDAR__!; h.commands.step(120); h.commands.killBoss(); return h.getState();
      });
      expect(resumed.run?.rewardIds).toEqual(before.run?.rewardIds);
      expect(resumed.run?.coins).toBe(before.run?.coins); expect(resumed.run?.score).toEqual(before.run?.score);
    }
    await info.attach('restauracao.json', { body: JSON.stringify({ mode, before, restored }), contentType: 'application/json' });
  });
}

for (const interruption of ['reload', 'fechar'] as const) {
  test(`T21: ${interruption} durante compra pendente mantém a revisão anterior sem duplicar débito`, async ({ page, context }) => {
    await bootCycle(page); await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.setWriteDelay(60_000));
    await cabinTab(page, 'buy'); await page.locator('[data-hud="service"][data-kind="ammo"]:visible').click(); await readyClick(page, 'confirm-service');
    await expect.poll(() => page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.status().pendingTx)).not.toBeNull();
    let restoredPage = page;
    if (interruption === 'fechar') { await page.close(); restoredPage = await context.newPage(); await restoredPage.goto('/?stage=3&autopause=0'); }
    await continueSaved(restoredPage);
    const s = await state(restoredPage);
    expect(s.run?.revision).toBe(0); expect(s.run?.coins).toBe(40);
    expect(s.weapons[0]?.reserve).toBe(48); expect(s.run?.visit?.services.ammo.remaining).toBe(2);
    if (restoredPage !== page) await restoredPage.close();
  });
}

test('T21: active corrompido recupera backup; ambos corrompidos recusam Continuar e preservam diagnóstico', async ({ page }) => {
  await bootCycle(page); await save(page);
  await page.goto('/?stage=3&autopause=0'); await expect(page.locator('[data-hud="menu"]')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('ultimoAndar.run.v1', '{corrompido'));
  await page.reload(); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'live-from-backup');
  await expect(page.locator('[data-hud="menu-status"]')).toContainText('⚠');
  await page.evaluate(() => { localStorage.setItem('ultimoAndar.run.v1', '{quebrado'); localStorage.setItem('ultimoAndar.backup.v1', '{quebrado'); });
  await page.reload(); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'corrupt');
  await expect(page.locator('[data-action="continue"]')).toHaveCount(0);
  await expect(page.locator('[data-hud="menu-status"]')).toContainText('⚠');
});

test('T21 U44: envelope assinado de versão incompatível não continua; staging nunca substitui active', async ({ page }) => {
  await bootCycle(page); await save(page);
  const raw = await page.evaluate(() => JSON.parse(localStorage.getItem('ultimoAndar.run.v1')!));
  await page.goto('/?stage=3&autopause=0'); await expect(page.locator('[data-hud="menu"]')).toBeVisible();
  const different = signEnvelope({ ...raw, contentVersion: 'versao-incompativel' });
  await page.evaluate(v => localStorage.setItem('ultimoAndar.run.v1', JSON.stringify(v)), different);
  await page.reload(); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'incompatible');
  await expect(page.locator('[data-action="continue"]')).toHaveCount(0);
  await page.evaluate(raw => { localStorage.setItem('ultimoAndar.run.v1', JSON.stringify(raw)); localStorage.setItem('ultimoAndar.staging.v1', JSON.stringify({ ...raw, payload: { ...raw.payload, coins: 99999 } })); }, raw);
  await continueSaved(page);
  expect((await state(page)).run?.coins).toBe(40); expect((await state(page)).run?.revision).toBe(0);
});

test('T21 U43/U63: morte persistida e marcador terminal impedem ressurreição até com backup vivo', async ({ page }, info) => {
  await bootCycle(page); await go(page, 'BOSS'); await save(page);
  const alive = await page.evaluate(() => localStorage.getItem('ultimoAndar.run.v1')!);
  await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setPlayerHealth(0));
  await expect(page.locator('[data-hud="death"]')).toBeVisible();
  await expect(page.locator('[data-hud="death"]')).toHaveAttribute('data-save', 'saved');
  const death = page.locator('[data-hud="death"]');
  for (const field of ['where', 'cause', 'last5s', 'score', 'time', 'seed', 'build', 'collect']) await expect(death.locator(`[data-field="${field}"]`)).not.toBeEmpty();
  await expect(death).toContainText('neste dispositivo'); await expect(death).not.toContainText(/ranking|mundial|global/i);
  await page.goto('/?stage=3&autopause=0'); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'terminal');
  await page.evaluate(alive => { localStorage.setItem('ultimoAndar.run.v1', '{quebrado'); localStorage.setItem('ultimoAndar.backup.v1', alive); }, alive);
  await page.reload();
  // Active ilegível + backup vivo bloqueado por marcador: runStore classifica como 'corrupt' (src/persist/README.md);
  // o essencial é não ressuscitar. A classificação fica registrada como observação O-03 em qa/etapa3-relatorio.md.
  await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', /^(terminal|corrupt)$/);
  await expect(page.locator('[data-action="continue"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.read().kind)).not.toMatch(/live/);
  await info.attach('marcador-terminal.json', { body: JSON.stringify(await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.read())), contentType: 'application/json' });
});

test('T21 U64: falha ao gravar morte mantém RAM morta e nunca afirma salvamento', async ({ page }) => {
  await bootCycle(page); await go(page, 'BOSS');
  await page.evaluate(() => { (window as any).__ULTIMO_ANDAR_PERSIST__.failNextWrites('quota', 20); window.__ULTIMO_ANDAR__!.commands.setPlayerHealth(0); });
  await expect(page.locator('[data-hud="death"]')).toBeVisible();
  await expect(page.locator('[data-hud="death"]')).toHaveAttribute('data-save', 'failed');
  expect((await state(page)).run?.flowState).toBe('MORTE'); expect((await state(page)).player.alive).toBe(false);
  await expect(page.locator('[data-hud="run-end-save"]')).not.toContainText('✓');
  await expect(page.locator('[data-hud="run-end-new"]')).not.toHaveAttribute('aria-disabled', 'true');
});

test('T21 U44: Storage negado oferece sessão sem salvar identificada, sem recorde durável', async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('bloqueado', 'SecurityError'); } }));
  await bootCycle(page, { start: false });
  await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'storage-unavailable');
  await expect(page.locator('[data-action="new-run"]')).toContainText('sessão sem salvar');
  await page.locator('[data-action="new-run"]').click(); await expect(page.locator('[data-hud="cabin"]')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.status().unsaved)).toBe(true);
  await expect(page.locator('[data-hud="save-badge"]')).toContainText('sessão sem salvar');
  await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setManualStepping(true); c.goToState('EXPLORACAO'); c.setPlayerHealth(0); });
  await expect(page.locator('[data-hud="death"]')).toHaveAttribute('data-save', 'unsaved');
  await expect(page.locator('[data-hud="run-end-save"]')).not.toContainText('✓');
  const storage = await context.storageState();
  expect(storage.origins.flatMap(o => o.localStorage).filter(k => k.name.startsWith('ultimoAndar.'))).toHaveLength(0);
  await page.reload(); await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'storage-unavailable');
  await expect(page.locator('[data-action="continue"]')).toHaveCount(0);
});

test('T21 U65: ocultar pausa antes de salvar, contagem 3→2→1, nova ocultação reinicia e Enter dispensa', async ({ page }) => {
  await bootCycle(page, { clock: true }); await go(page, 'EXPLORACAO'); await page.clock.runFor(32);
  const setVisibility = async (value: 'hidden' | 'visible') => page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value }); document.dispatchEvent(new Event('visibilitychange'));
  }, value);
  const before = await state(page);
  await setVisibility('hidden'); await page.clock.runFor(32);
  expect((await state(page)).phase).toBe('paused');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ultimoAndar.run.v1')!).payload.paused)).toBe(true);
  await setVisibility('visible');
  await expect(page.locator('[data-hud="countdown"]')).toHaveAttribute('data-value', '3');
  await page.clock.runFor(1000); await expect(page.locator('[data-hud="countdown"]')).toHaveAttribute('data-value', '2');
  await page.clock.runFor(1000); await expect(page.locator('[data-hud="countdown"]')).toHaveAttribute('data-value', '1');
  expect((await state(page)).tick).toBe(before.tick);
  await setVisibility('hidden'); await setVisibility('visible');
  await expect(page.locator('[data-hud="countdown"]')).toHaveAttribute('data-value', '3');
  await page.keyboard.press('Enter'); expect((await state(page)).phase).toBe('running');
  await setVisibility('hidden'); await setVisibility('visible'); await page.keyboard.press('Escape');
  await expect(page.locator('[data-hud="pause-menu"]')).toBeVisible();
});

test('T21: snapshot fora da lista/tamanho é recusado sem alterar tentativa viva', async ({ page }) => {
  await bootCycle(page); await go(page, 'BOSS');
  const r = await page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands, good = c.serializeRun()!;
    const before = h.getState();
    const unknown = c.restoreRun({ ...good, payload: { ...good.payload, campoDesconhecido: true } });
    const tooBig = c.validateRun({ ...good, payload: { ...good.payload, campoDesconhecido: 'x'.repeat(2 * 1024 * 1024) } });
    return { before, unknown, tooBig, after: h.getState() };
  });
  expect(r.unknown.ok).toBe(false); expect(r.tooBig.ok).toBe(false); expect(r.after).toEqual(r.before);
});

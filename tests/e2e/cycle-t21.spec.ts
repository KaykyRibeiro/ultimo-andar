/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { bootCycle, go, state, readyClick, cabinTab, clearEncounter, worldKey, save, continueSaved } from './cycle-helpers';

test.describe('T21 — mapa, fluxo, B001 e pontuação', () => {
  test.beforeEach(async ({ page }) => { test.setTimeout(90_000); await bootCycle(page); });

  test('1000 sementes: grafo conectado, orçamento 30 e 32 variantes; reserva e erro seguros', async ({ page }, info) => {
    const r = await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands, errors: string[] = [], variants = new Set<string>(); let fallbacks = 0;
      for (let seed = 0; seed < 1000; seed++) {
        const a = c.generateMap(seed);
        if (!a.ok || !a.map) { errors.push(`${seed}: geração recusada`); continue; }
        const m = a.map, seen = new Set(['R0']); let changed = true;
        while (changed) { changed = false; for (const e of m.edges) if (seen.has(e.from) && !seen.has(e.to)) { seen.add(e.to); changed = true; } }
        if (seen.size !== 5 || m.rooms.length !== 5 || m.edges.length !== 8) errors.push(`${seed}: grafo`);
        if (m.rooms.reduce((n, room) => n + room.budget, 0) !== 30) errors.push(`${seed}: orçamento`);
        const ids = m.rooms.flatMap(room => room.waves.flatMap(w => w.emissionIds));
        if (ids.length !== 30 || new Set(ids).size !== 30) errors.push(`${seed}: IDs`);
        if (m.rooms.some(room => room.waves.some(w => w.E001 + w.E002 > 6))) errors.push(`${seed}: teto`);
        if (seed < 10 && JSON.stringify(a.map) !== JSON.stringify(c.generateMap(seed).map)) errors.push(`${seed}: não determinístico`);
        variants.add(m.variant + JSON.stringify(m.rooms.map(room => [room.templateId, room.transform, room.ports])));
        if (m.fallback) fallbacks++;
      }
      const fallback = c.generateMap(42, { rejectAttempts: 20 });
      const invalid = c.generateMap(42, { rejectAttempts: 20, corruptFallback: true });
      c.goToState('EXPLORACAO');
      return { errors, variants: variants.size, fallbacks, fallback, invalid, validation: c.validateMap() };
    });
    expect(r.errors).toEqual([]); expect(r.variants).toBe(32); expect(r.fallbacks).toBe(0);
    expect(r.fallback.ok).toBe(true); expect(r.fallback.map?.fallback).toBe(true); expect(r.fallback.attemptsTried).toBe(21); // 20 candidatos + reserva
    expect(r.invalid.ok).toBe(false); expect(r.invalid.map).toBeNull();
    expect(r.validation?.ok).toBe(true); expect(Object.values(r.validation!.checks).every(Boolean)).toBe(true);
    await info.attach('1000-seeds.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
  });

  test('spawns reais: aviso 0,9 s, distância ≥96, fora da cruz segura e ondas finitas', async ({ page }, info) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.goToState('EXPLORACAO'); c.goToRoom('R1'); c.setPlayerInvulnerable(true);
      const index = h.getEvents().nextIndex, errors: string[] = [], seen = new Set<number>(); let max = 0;
      for (let i = 0; i < 1200; i++) {
        c.step(); const s = h.getState(); max = Math.max(max, s.enemies.length);
        for (const e of s.enemies) if (e.state !== 'SPAWN_WARNING' && !seen.has(e.id)) {
          seen.add(e.id);
          if (Math.hypot(e.x - s.player.x, e.y - s.player.y) < 96 - 1e-7) errors.push('spawn perto');
          if ((e.x >= 32 && e.x <= 608 && e.y >= 128 && e.y <= 224) || (e.x >= 288 && e.x <= 384 && e.y >= 32 && e.y <= 320)) errors.push('spawn na cruz');
          c.killEnemy(e.id);
        }
        if (s.run?.rooms.find(r => r.roomId === 'R1')?.encounter.phase === 'cleared') break;
      }
      const ev = h.getEvents(index).events;
      for (const material of ev.filter(e => e.type === 'enemyMaterialized')) {
        const warning = ev.find(e => e.type === 'enemySpawnWarning' && e.enemyId === material.enemyId);
        if (!warning || material.tick - warning.tick < 54) errors.push('aviso curto');
      }
      const before = h.getState(); c.goToRoom('R0'); c.goToRoom('R1'); c.step(300);
      return { errors, max, ids: seen.size, before: before.run?.rooms.find(r => r.roomId === 'R1'), after: h.getState().run?.rooms.find(r => r.roomId === 'R1'), events: ev };
    });
    expect(r.errors).toEqual([]); expect(r.max).toBeLessThanOrEqual(6); expect(r.ids).toBe(12);
    expect(r.before?.encounter).toMatchObject({ phase: 'cleared', materialized: 12, killed: 12 });
    expect(r.after?.encounter).toEqual(r.before?.encounter);
    await info.attach('spawns-r1.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });

  test('dash: porta trancada barra trajeto; aberta permite atravessar sem trocar sala', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.goToState('EXPLORACAO'); c.goToRoom('R1'); c.setWavesEnabled(false);
      const d = h.getState().run!.doors.find(d => d.port === 'E')!;
      const valid = c.setPlayerPosition(d.anchor.x - 70, d.anchor.y);
      c.setInput({ move: { x: 1, y: 0 }, fire: false }); c.action('dash'); const locked = c.step(12);
      c.setInput({ move: { x: 0, y: 0 } }); c.completeRoom('R1');
      c.setPlayerPosition(d.anchor.x - 70, d.anchor.y); c.setDashCharges(2);
      c.setInput({ move: { x: 1, y: 0 } }); c.action('dash'); const open = c.step(12);
      return { valid, d, locked, open };
    });
    expect(r.valid).toBe(true); expect(r.d.locked).toBe(true);
    expect(r.locked.player.x + r.locked.player.radius).toBeLessThanOrEqual(r.d.opening.x);
    expect(r.open.player.x).toBeGreaterThan(r.d.opening.x);
    expect(r.open.run?.activeRoomId).toBe('R1');
  });

  test('B001 fases A/A/B→B/A: sinais, recuperação, armadura e transição após compromisso', async ({ page }, info) => {
    await go(page, 'BOSS');
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands, idx = h.getEvents().nextIndex;
      const b = h.getState().run!.boss!;
      let placed = false;
      for (const dx of [-80, 80, -70, 70]) if (c.setPlayerPosition(b.x + dx, b.y + 40)) { placed = true; break; }
      c.step(2400);
      const first = h.getEvents(idx).events;
      for (let i = 0; i < 1800 && h.getState().run!.boss!.state !== 'PREPARE_A'; i++) c.step();
      const committed = h.getState().run!.boss!.state;
      c.setBossHealth(240); const pending = h.getState().run!.boss;
      const cut = h.getEvents().nextIndex; c.step(1800);
      const second = h.getEvents(cut).events;
      return { placed, committed, pending, first, second, final: h.getState().run!.boss };
    });
    expect(r.placed).toBe(true); expect(r.committed).toBe('PREPARE_A'); expect(r.pending).toMatchObject({ phase: 1, pendingPhase: true });
    const first = r.first.filter(e => e.type === 'bossStateChanged').filter(e => e.from !== e.to);
    expect(first.filter(e => e.to === 'PREPARE_A' || e.to === 'PREPARE_B').slice(0, 6).map(e => e.to)).toEqual(['PREPARE_A', 'PREPARE_A', 'PREPARE_B', 'PREPARE_A', 'PREPARE_A', 'PREPARE_B']);
    const checkDurations = (events: typeof r.first, phase2: boolean) => {
      const changes = events.filter(e => e.type === 'bossStateChanged').filter(e => e.from !== e.to);
      for (let i = 0; i + 1 < changes.length; i++) {
        const a = changes[i]!, b = changes[i + 1]!, dt = b.tick - a.tick;
        if (a.to === 'PREPARE_A') expect(dt).toBe(54);
        if (a.to === 'PREPARE_B') expect(dt).toBe(60);
        if (a.to === 'ARM_PINNED' || a.to === 'FOLLOW_THROUGH') expect(dt).toBe(60);
        if (a.to === 'RECOVERY') expect(dt).toBeGreaterThanOrEqual(72);
        if (a.to === 'PHASE_TRANSITION') expect(dt).toBe(72);
        if (a.to === 'WAIT') expect(dt).toBe(phase2 ? 108 : 120);
      }
    };
    checkDurations(r.first, false); checkDurations(r.second, true);
    const second = r.second.filter(e => e.type === 'bossStateChanged').filter(e => e.from !== e.to);
    expect(second.slice(0, 4).map(e => e.to)).toEqual(['SWING_A', expect.stringMatching(/ARM_PINNED|FOLLOW_THROUGH/), 'RECOVERY', 'PHASE_TRANSITION']);
    expect(second.filter(e => e.to === 'PREPARE_A' || e.to === 'PREPARE_B').slice(0, 4).map(e => e.to)).toEqual(['PREPARE_B', 'PREPARE_A', 'PREPARE_B', 'PREPARE_A']);
    expect(r.final).toMatchObject({ phase: 2, health: 240 });
    await info.attach('fsm-b001.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });

  test('reforços: quatro simultâneos, oito vitalícios; caixa 35% gera 12 uma vez', async ({ page }, info) => {
    await go(page, 'BOSS');
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands, idx = h.getEvents().nextIndex;
      c.setBossHealth(340); c.setBossHealth(200); let max = 0;
      for (let i = 0; i < 2400; i++) {
        c.step(); const s = h.getState(); max = Math.max(max, s.enemies.length);
        if (i % 90 === 0) { const e = s.enemies.find(e => e.state !== 'SPAWN_WARNING'); if (e) c.killEnemy(e.id); }
      }
      const issued = h.getState().run!.boss!.reinforcements;
      c.setBossHealth(141); const locked = h.getState().crates.find(c => c.instanceId === 'boss-supply-1');
      c.setBossHealth(140); c.setBossHealth(100); const unlocked = h.getState().crates.find(c => c.instanceId === 'boss-supply-1')!;
      c.setPlayerPosition(unlocked.x - 20, unlocked.y); c.setInput({ move: { x: 0, y: 0 }, fire: false });
      c.interact(); c.step(); const opened = h.getState(); c.interact(); c.step();
      return { max, issued, locked, unlocked, opened, events: h.getEvents(idx).events };
    });
    expect(r.max).toBeLessThanOrEqual(4); expect(r.issued.issued).toBe(8);
    expect(r.locked?.unlocked).toBe(false); expect(r.unlocked.unlocked).toBe(true);
    expect(r.events.filter(e => e.type === 'bossCrateUnlocked')).toHaveLength(1);
    expect(r.events.filter(e => e.type === 'crateOpened' && e.crateId === 'boss-supply-1')).toHaveLength(1);
    expect(r.opened.capsules.filter(c => c.crateId === 'boss-supply-1')).toHaveLength(12);
    expect(new Set(r.events.filter(e => e.type === 'enemySpawnWarning').map(e => e.enemyId)).size).toBe(8);
    await info.attach('reforcos-e-caixa.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });

  test('SAQUE único, moedas, pontuação e reload conservam recompensa e retirada sem farming', async ({ page }) => {
    await go(page, 'BOSS');
    const before = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setNextBossRewardRolls([0.1]); c.killBoss(); c.killBoss(); const s = h.getState();
      const coin = s.run!.coinPickups.find(p => p.value === 35)!;
      c.setPlayerPosition(coin.x, coin.y + 6); c.interact(); c.step(59);
      const locked = h.getState(); c.step();
      return { initial: s, locked, unlocked: h.getState() };
    });
    expect(before.initial.run?.rewardIds).toHaveLength(1);
    expect(before.initial.run?.score.bossPoints).toBe(200);
    expect(before.initial.capsules.filter(c => c.source === 'boss')).toHaveLength(1);
    expect(before.initial.hearts).toHaveLength(2);
    expect(before.locked.run?.coins).toBe(40); expect(before.unlocked.run?.coins).toBe(75);
    await save(page); await continueSaved(page);
    const after = await state(page);
    expect(after.run?.rewardIds).toEqual(before.unlocked.run?.rewardIds);
    expect(after.run?.score).toEqual(before.unlocked.run?.score);
    expect(after.run?.coins).toBe(75);
    expect(after.groundWeapons.map(w => w.instanceId)).toEqual(before.unlocked.groundWeapons.map(w => w.instanceId));
  });

  test('ciclo MENU→CABINE→ENTRADA→salas→BOSS→SAQUE→RETORNO→prévia→FIM por UI e E', async ({ page }, info) => {
    // A fixture começou pela mesma integração do menu; a rota usa portas/terminal reais.
    await readyClick(page, 'cabin-door'); await expect(page.locator('[data-hud="departure-summary"]')).toBeVisible();
    await readyClick(page, 'depart-confirm');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(3));
    await expect(page.locator('[data-hud="veil"]')).not.toBeVisible();
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setPlayerInvulnerable(true));
    for (const room of ['R1', 'R2']) {
      await page.evaluate(() => {
        const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find(d => d.port === 'E')!;
        h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y);
      });
      await worldKey(page);
      expect((await state(page)).run?.activeRoomId).toBe(room);
      await clearEncounter(page);
    }
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, t = h.getState().run!.terminal!; h.commands.setPlayerPosition(t.x - 20, t.y); });
    await worldKey(page);
    expect((await state(page)).run?.rooms.find(r => r.roomId === 'R2')?.objectiveComplete).toBe(true);
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find(d => d.kind === 'arena')!; h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y); });
    await worldKey(page);
    await expect(page.locator('[data-hud="arena-cancel"]')).toBeFocused(); await readyClick(page, 'arena-confirm');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.step(2); c.killBoss(); c.step(60); });
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors[0]!; h.commands.setPlayerPosition(d.anchor.x + 12, d.anchor.y); });
    await worldKey(page);
    await expect(page.locator('[data-hud="return-cancel"]')).toBeFocused(); await readyClick(page, 'return-confirm');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(3));
    await expect(page.locator('[data-hud="cabin"]')).toHaveAttribute('data-preview', 'true');
    const preview = page.locator('[data-hud="confirm-dialog"]'); await expect(preview).toContainText('FIM DA FATIA');
    await page.keyboard.press('Escape');
    await cabinTab(page, 'buy');
    await expect(page.locator('[data-hud="offer"]:visible').first()).toContainText('PRÉVIA');
    await cabinTab(page, 'prepare'); await readyClick(page, 'cabin-door'); await readyClick(page, 'depart-confirm');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(3));
    await expect(page.locator('[data-hud="slice-end"]')).toBeVisible();
    const s = await state(page); expect(s.run?.flowState).toBe('FIM_FATIA'); expect(s.run?.score.settlementPoints).toBe(100);
    const events = await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().events);
    expect(events.filter(e => e.type === 'floorSettled')).toHaveLength(1);
    expect(events.filter(e => e.type === 'mapGenerated')).toHaveLength(1);
    await info.attach('ciclo-completo.json', { body: JSON.stringify({ state: s, events }), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath('fim-da-fatia.png') });
  });
});

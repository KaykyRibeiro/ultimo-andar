/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { setupGame } from './helpers';

test.describe('T13 — HUD da sobrevivência U21–U41', () => {
  test.beforeEach(async ({ page }) => {
    await setupGame(page, { stage: 2, manualStepping: true, disableWaves: true });
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false }));
  });

  test('U21/U22/U23/U26: vazios, rolagem, elemento, raridade e NOVA com 2/5', async ({ page }, info) => {
    const card = page.locator('[data-hud="weapon-2"]');
    await expect(card).toHaveAttribute('data-empty', 'true');
    await expect(card).toContainText('VAZIO');
    await expect(card).toHaveCSS('border-top-style', 'dashed');
    await expect(page.locator('[data-hud="weapon-1"]')).toContainText('COMUM');
    await expect(page.locator('[data-hud="weapon-1"] .emblem')).toHaveText('■');
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.action('weapon-2'); c.step(); c.action('weapon-next'); c.step();
      return h.getState().player.activeWeaponSlot;
    });
    expect(r).toBe(0);
    await expect(card).toContainText('nada para equipar');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.interact(); c.step(); });
    await expect(card).toHaveAttribute('data-instance', 'arena-w002');
    await expect(card).toHaveClass(/active/);
    await expect(card).toContainText('NOVA');
    await expect(card.locator('.card-mag')).toHaveText('▲2');
    await expect(card.locator('.card-res')).toHaveText('5');
    const cycle = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands, slots: number[] = [];
      for (let i = 0; i < 4; i++) { c.action('weapon-next'); c.step(); slots.push(h.getState().player.activeWeaponSlot); }
      return slots;
    });
    expect(cycle).toEqual([0, 1, 0, 1]);
    await page.locator('[data-hud="stage"]').screenshot({ path: info.outputPath('hud-inventario.png'), style: '.stage { filter: grayscale(1); }' });
  });

  test('U24/U25: alcance 31/32/33, cobertura e desempate de alvo único', async ({ page }) => {
    const label = page.locator('[data-hud="ground-label"][data-target="true"]');
    for (const distance of [31, 32]) {
      await page.evaluate(d => { const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerPosition(144 - d, 176); c.step(); }, distance);
      await expect(label).toBeVisible();
      await expect(label).toContainText('REVÓLVER DO PORTEIRO');
      await expect(label).toContainText('Revólver');
      await expect(label).toContainText('Físico');
      await expect(label).toContainText('2/5');
      await expect(label).toContainText('Recolher');
    }
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerPosition(111, 176); c.step(); });
    await expect(label).not.toBeVisible();
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(400, 176); c.spawnCrate(420, 176, { instanceId: 'caixa-empate' });
      c.spawnWeapon(380, 176, { definitionId: 'W003', instanceId: 'arma-z' });
      c.spawnWeapon(400, 156, { definitionId: 'W002', instanceId: 'arma-a' }); c.step();
      const tie = h.getState().interaction.target;
      c.spawnCrate(400, 186, { instanceId: 'caixa-perto' }); c.step();
      return { tie, nearer: h.getState().interaction.target };
    });
    expect(r.tie?.id).toBe('arma-a');
    expect(r.nearer?.id).toBe('caixa-perto');
    await expect(page.locator('[data-hud="crate-label"]')).toBeVisible();
    await expect(label).not.toBeVisible();
    // Cursor e arma em lados opostos da mesa: distância 22, segmento bloqueado.
    const blocked = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.spawnWeapon(170, 112, { definitionId: 'W002', instanceId: 'dentro-mesa' });
      c.setPlayerPosition(148, 112); c.step(); return h.getState().interaction.target;
    });
    expect(blocked).toBeNull();
  });

  test('U28/U29/U30: todos os campos, diferenças e munição viva sem DPS', async ({ page }, info) => {
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false }); c.interact(); c.step();
    });
    const panel = page.locator('[data-hud="compare-panel"]');
    await expect(panel).toBeVisible();
    const fields = ['name', 'family', 'element', 'rarity', 'upgradeLevel', 'affixes', 'damagePerActivation', 'intervalSeconds', 'ammoCost', 'magazine', 'magazineCapacity', 'reserve', 'reserveCapacity', 'range', 'area', 'effects', 'synergyTradeoff'];
    for (const field of fields) {
      const row = panel.locator(`[data-fields~="${field}"]`);
      await expect(row).toHaveCount(1);
      expect(await row.getAttribute('data-current')).toBeTruthy();
      // A linha qualitativa "troca" ocupa a largura das duas colunas.
      if (field !== 'synergyTradeoff') expect(await row.getAttribute('data-incoming')).toBeTruthy();
    }
    await expect(panel.locator('[data-fields~="affixes"]')).toContainText('nenhum');
    await expect(panel.locator('[data-fields~="effects"]')).toContainText('nenhum');
    await expect(panel).not.toContainText(/dps/i);
    for (const [field, delta] of [['damagePerActivation', 'up'], ['intervalSeconds', 'down'], ['ammoCost', 'equal'], ['range', 'up'], ['reserveCapacity', 'down']]) {
      await expect(panel.locator(`[data-fields~="${field}"]`)).toHaveAttribute('data-delta', delta!);
    }
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.setInput({ aim: { x: 300, y: 151 }, fire: true }); c.step(); c.setInput({ fire: false }); c.spawnCapsule(112, 176); c.step();
    });
    await expect(panel.locator('[data-fields~="magazine"]')).toHaveAttribute('data-current', '11 / 12');
    await expect(panel.locator('[data-fields~="reserve"]')).toHaveAttribute('data-current', '49 / 120');
    await page.screenshot({ path: info.outputPath('comparacao-viva.png') });
  });

  test('U31/U32: anel acompanha 18/30 passos, soltar zera, confirmação não repete', async ({ page }) => {
    // f15 dura 300 ms de parede; IPC/asserções sob carga podem perder essa janela.
    // Reabrir com clock instalado desde o boot permite observar os mesmos 300 ms
    // sem que o tempo das chamadas ao driver consuma o feedback transitório.
    await page.clock.install();
    await setupGame(page, { stage: 2, manualStepping: true, disableWaves: true });
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false });
      c.setInteractHeld(true); c.step(); c.step(18);
    });
    await page.clock.runFor(32);
    const ring = page.locator('[data-hud="hold-ring"]');
    await expect(ring).toHaveAttribute('data-frame', 'f09');
    await expect(ring).toHaveAttribute('data-progress', '0.600');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setInteractHeld(false); c.step(); });
    await page.clock.runFor(32);
    await expect(page.locator('[data-hud="compare-panel"]')).toHaveAttribute('data-state', 'released');
    await expect(ring).toHaveAttribute('data-progress', '0.000');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setInteractHeld(true); c.step(30); });
    await page.clock.runFor(32);
    await expect(ring).not.toHaveAttribute('data-frame', 'f15');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step());
    await page.clock.runFor(32);
    await expect(ring).toHaveAttribute('data-frame', 'f15');
    await expect(page.locator('[data-hud="ground-label"][data-target="true"]')).toContainText('Solte E');
    await page.clock.runFor(300);
    await expect(ring).toHaveAttribute('data-frame', 'f00');
    const n = await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!; h.commands.step(90); return h.getEvents().events.filter(e => e.type === 'weaponReplaced').length; });
    expect(n).toBe(1);
  });

  test('U33: seleção, dash, Q, alcance e pausa cancelam comparação e hold', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands, results: Array<{ scenario: string; reasons: string[]; compare: unknown; replaced: number }> = [];
      for (const scenario of ['slot', 'dash', 'heal', 'range', 'pause']) {
        c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
        const idx = h.getEvents().nextIndex;
        c.setPlayerHealth(50); c.setInteractHeld(true); c.step(19);
        if (scenario === 'slot') c.action('weapon-2');
        if (scenario === 'dash') c.action('dash');
        if (scenario === 'heal') c.action('heal');
        if (scenario === 'range') c.setPlayerPosition(80, 176);
        if (scenario === 'pause') { c.pause(); c.resume(); }
        c.step(90);
        results.push({ scenario, reasons: h.getEvents(idx).events.filter(e => e.type === 'comparisonCancelled').map(e => e.reason), compare: h.getState().interaction.comparison, replaced: h.getEvents(idx).events.filter(e => e.type === 'weaponReplaced').length });
      }
      return results;
    });
    expect(r.map(v => v.reasons)).toEqual([['active-slot-change'], ['dash-start'], ['heal-start'], ['out-of-range'], ['pause']]);
    for (const result of r) { expect(result.compare).toBeNull(); expect(result.replaced).toBe(0); }
  });

  test('U34: grade de mira de 16u não fica coberta por painel/rótulos/avisos/marcadores', async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false });
      c.spawnCapsule(240, 160); c.advanceTime(25); c.interact(); c.step();
    });
    const r = await page.evaluate(async () => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const root = document.querySelector<HTMLElement>('[data-hud="stage"]')!;
      const bounds = root.getBoundingClientRect(), scale = Number(root.dataset.scale);
      const errors: unknown[] = [], positions = new Set<string>(); let points = 0;
      const selectors = '[data-hud="ground-label"], [data-hud="crate-label"], [data-hud="compare-panel"], [data-hud="notice"], [data-hud="ammo-alert"], [data-hud="expiry-marker"], [data-hud="hold-ring"]';
      for (let y = 40; y <= 312; y += 16) for (let x = 12; x <= 628; x += 16) {
        c.setInput({ aim: { x, y: y - 4 } }); c.step();
        // O HUD recebe o retrato no frame Phaser, não dentro de commands.step().
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        points++;
        positions.add(document.querySelector('[data-hud="compare-panel"]')!.getAttribute('data-position')!);
        for (const el of document.querySelectorAll<HTMLElement>(selectors)) {
          const b = el.getBoundingClientRect(); if (!b.width || !b.height || getComputedStyle(el).visibility === 'hidden') continue;
          const left = (b.left - bounds.left) / scale, top = (b.top - bounds.top) / scale;
          if (left < x + 16 && left + b.width / scale > x - 16 && top < y + 16 && top + b.height / scale > y - 16) {
            if (errors.length < 20) errors.push({ x, y, hud: el.dataset.hud, left, top, w: b.width / scale, h: b.height / scale });
          }
        }
      }
      return { points, positions: [...positions], errors };
    });
    expect(r.points).toBe(702);
    expect(r.errors).toEqual([]);
    expect(r.positions).toContain('R-alto');
    expect(r.positions).toContain('R-baixo');
    await info.attach('grade-mira.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });

  test('U35: painel sem foco/clique, disparo real continua e Escape pausa sem trocar', async ({ page }) => {
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false }); c.interact(); c.step();
    });
    const panel = page.locator('[data-hud="compare-panel"]');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('pointer-events', 'none');
    await expect(panel.locator('button,input,a,[tabindex]')).toHaveCount(0);
    const box = (await panel.boundingBox())!;
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setInput(null); c.setManualStepping(false); });
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 80 });
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().events.filter(e => e.type === 'shotFired').length)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-hud="pause-menu"]')).toBeVisible();
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().interaction.comparison)).toBeNull();
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().events.filter(e => e.type === 'weaponReplaced').length)).toBe(0);
  });

  test('U36/U37/U38: caixa, aviso de reserva e coração com listras/+10', async ({ page }) => {
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerPosition(540, 176); c.step(); });
    await expect(page.locator('[data-hud="crate-label"]')).toContainText('Abrir');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.interact(); c.step(); });
    await expect(page.locator('[data-hud="notice"]')).toContainText('+6 cápsulas no chão');
    await expect(page.locator('[data-hud="crate-label"]')).not.toBeVisible();
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerPosition(400, 176); c.setWeaponAmmo(0, 12, 120); c.spawnCapsule(400, 176); c.step(); });
    await expect(page.locator('[data-hud="ammo-alert"]')).toContainText('cápsula fica no chão');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.spawnHeart(400, 176); c.step(); });
    await expect(page.locator('[data-hud="notice"]')).toContainText('VIDA CHEIA');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerHealth(50); c.step(); });
    await expect(page.locator('[data-hud="heart-plus"]')).toHaveText('+10');
    await expect(page.locator('[data-hud="heart-heal"]')).toHaveClass(/on/);
    await expect(page.locator('[data-hud="heart-heal"]')).toHaveCSS('background-image', /repeating-linear-gradient/);
    await expect(page.locator('[data-hud="health"]')).toHaveText('60/100');
  });

  test('U37/U39: teclas sugeridas, marcadores 5→4 pontos e pausa congela', async ({ page }) => {
    await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false });
      c.setWeaponAmmo(0, 12, 120); c.spawnCapsule(112, 176); c.step();
    });
    await expect(page.locator('[data-hud="ammo-alert"]')).toContainText('troque de arma [2] [3]');
    const ids = await page.evaluate(() => {
      const c = window.__ULTIMO_ANDAR__!.commands; c.setPlayerPosition(400, 176);
      const capsule = c.spawnCapsule(500, 100); c.advanceTime(10);
      const heart = c.spawnHeart(500, 130); c.advanceTime(15);
      return { capsule, heart };
    });
    const cap = page.locator(`[data-hud="expiry-marker"][data-kind="capsule"][data-item="${ids.capsule}"]`);
    const heart = page.locator(`[data-hud="expiry-marker"][data-kind="heart"][data-item="${ids.heart}"]`);
    await expect(cap).toHaveAttribute('data-dots', '5');
    await expect(heart).toHaveAttribute('data-dots', '5');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.pause(); c.advanceTime(40); });
    await expect(cap).toHaveAttribute('data-dots', '5');
    await expect(heart).toHaveAttribute('data-dots', '5');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.resume(); c.advanceTime(1); });
    await expect(cap).toHaveAttribute('data-dots', '4');
    await expect(heart).toHaveAttribute('data-dots', '4');
  });

  test('U41: E real recolhe, compara, confirma, seleciona espaço e cancela com Esc', async ({ page }) => {
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands; c.setInput(null); c.setManualStepping(false); });
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-hud="weapon-2"]')).toHaveAttribute('data-instance', 'arena-w002');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setPlayerPosition(240, 176));
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-hud="weapon-3"]')).toHaveAttribute('data-instance', 'arena-w003');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.spawnWeapon(240, 186, { definitionId: 'W001', magazine: 2, reserve: 3, instanceId: 'quarta-real' }));
    await page.keyboard.down('KeyE');
    await expect(page.locator('[data-hud="weapon-3"]')).toHaveAttribute('data-instance', 'quarta-real');
    await page.keyboard.up('KeyE');
    await page.keyboard.press('Digit1');
    await page.keyboard.press('KeyE');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().interaction.comparison?.slot)).toBe(0);
    await page.keyboard.press('Digit2');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().interaction.comparison)).toBeNull();
    await page.keyboard.press('KeyE'); await page.keyboard.press('Escape');
    await expect(page.locator('[data-hud="pause-menu"]')).toBeVisible();
  });

  test('U40: reduzir flashes mantém estilos dos elementos novos sem oscilar mais de 3 vezes/s', async ({ page }, info) => {
    await page.keyboard.press('Escape'); await page.locator('[data-hud="pause-settings"]').click();
    await page.locator('[data-hud="setting-reduceFlashes"]').click();
    await page.locator('[data-hud="settings-back"]').click(); await page.locator('[data-hud="pause-resume"]').click();
    const r = await page.evaluate(async () => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 280 }, fire: false });
      c.spawnCapsule(500, 100); c.advanceTime(25); c.setInteractHeld(true); c.step();
      const selectors = ['[data-hud="hold-ring"]', '[data-hud="compare-panel"]', '[data-hud="expiry-marker"]', '[data-hud="weapon-1"]'];
      const last = new Map<string, string>(), changes: Record<string, number> = {};
      const start = performance.now(); let samples = 0;
      while (performance.now() - start < 1000) {
        c.step(); await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); samples++;
        for (const selector of selectors) {
          const el = document.querySelector(selector); if (!el) continue;
          const s = getComputedStyle(el), signature = `${s.opacity}/${s.filter}/${s.visibility}/${s.display}`;
          if (last.has(selector) && last.get(selector) !== signature) changes[selector] = (changes[selector] ?? 0) + 1;
          last.set(selector, signature);
        }
      }
      return { samples, durationMs: performance.now() - start, changes, reduced: h.getHudState().settings.reduceFlashes };
    });
    expect(r.reduced).toBe(true); expect(r.samples).toBeGreaterThan(3);
    for (const changes of Object.values(r.changes)) expect(changes).toBeLessThanOrEqual(3);
    await info.attach('estilos-1s.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });

  test('configurações persistem; JSON inválido e Storage bloqueado usam padrão', async ({ page }) => {
    await page.keyboard.press('Escape'); await page.locator('[data-hud="pause-settings"]').click();
    await page.locator('[data-hud="setting-reduceFlashes"]').click();
    await page.reload(); await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__);
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getHudState().settings.reduceFlashes)).toBe(true);
    await page.evaluate(() => localStorage.setItem('ultimo-andar.settings.v1', '{invalido'));
    await page.reload(); await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__);
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getHudState().settings)).toEqual({ volume: 100, reduceShake: false, reduceFlashes: false });
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
    await page.reload(); await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__);
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getHudState().settings)).toEqual({ volume: 100, reduceShake: false, reduceFlashes: false });
    await page.keyboard.press('Escape'); await page.locator('[data-hud="pause-settings"]').click();
    await page.locator('[data-hud="setting-reduceFlashes"]').click();
    expect(await page.evaluate(() => window.__ULTIMO_ANDAR__!.getHudState().settings.reduceFlashes)).toBe(true);
  });
});

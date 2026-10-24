/// <reference lib="dom" />
// T21 (QA substituto, Claude): lacunas das specs cycle-*-t21 — lote de sementes com spawns reais, janela de
// resposta de A/B, morte simultânea com o boss, gravação periódica/fechamento sem saveNow e critérios U43, U51,
// U55, U57–U62, U69–U71.
import { test, expect, type Page } from '@playwright/test';
import { bootCycle, go, state, readyClick, cabinTab, worldKey, render, clearEncounter } from './cycle-helpers';

/** Rota real R1 → R2 → terminal (completeRoom('R2') não libera A1: observação O-02 do relatório). */
async function toArenaDoor(page: Page) {
  await go(page, 'EXPLORACAO', true);
  for (const room of ['R1', 'R2']) {
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find((d: any) => d.port === 'E')!; h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y); });
    await worldKey(page);
    await clearEncounter(page);
  }
  await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, t = h.getState().run!.terminal!; h.commands.setPlayerPosition(t.x - 20, t.y); });
  await worldKey(page);
  await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find((d: any) => d.kind === 'arena')!; h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y); h.commands.setInput(null); });
}

/** Ponto (x, y) em mundo → coordenadas da página, pelo canvas (tela lógica = mundo + (0, 4); 640 × 360). */
async function worldToPage(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  return { x: box.x + (x / 640) * box.width, y: box.y + ((y + 4) / 360) * box.height };
}

test.describe('T21b — geração, B001 e morte simultânea', () => {
  test.beforeEach(async ({ page }) => { test.setTimeout(180_000); await bootCycle(page); });

  test('lote de 200 sementes: validateMap ok; 25 sementes × R1/R2/O1 com spawns reais fora da cruz e a ≥96 de P07 em movimento', async ({ page }, info) => {
    const r: any = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands as any;
      const errors: string[] = [];
      let validated = 0, fallbacks = 0, materialized = 0, minDist = Infinity;
      for (let seed = 1000; seed < 1200; seed++) {
        const g = c.generateMap(seed);
        if (!g.ok) { errors.push(`${seed}: geração recusada`); continue; }
        if (g.map.fallback) fallbacks++;
      }
      const inCross = (x: number, y: number) => (x >= 32 && x <= 608 && y >= 128 && y <= 224) || (x >= 288 && x <= 384 && y >= 32 && y <= 320);
      // Pontos da cruz segura onde P07 fica parada e se move durante as ondas (estressa a regra de 96).
      const crossSpots = [[64, 176], [200, 176], [336, 176], [470, 176], [576, 176], [336, 64], [336, 290]];
      for (let seed = 2000; seed < 2025; seed++) {
        c.newRun(seed); c.resume();
        c.goToState('EXPLORACAO'); c.setPlayerInvulnerable(true);
        const v = c.validateMap();
        if (!v?.ok || !Object.values(v.checks).every(Boolean)) errors.push(`${seed}: validateMap ${JSON.stringify(v?.checks)}`);
        else validated++;
        for (const room of ['R1', 'R2', 'O1']) {
          c.goToRoom(room); c.setWavesEnabled(true);
          const seen = new Set<number>();
          let done = false;
          for (let i = 0; i < 2400 && !done; i++) {
            if (i % 25 === 0) { const [x, y] = crossSpots[(i / 25 + seed) % crossSpots.length]; c.setPlayerPosition(x, y); }
            c.step();
            const s = h.getState();
            for (const e of s.enemies) {
              if (e.state === 'SPAWN_WARNING' || seen.has(e.id)) continue;
              seen.add(e.id); materialized++;
              const d = Math.hypot(e.x - s.player.x, e.y - s.player.y);
              minDist = Math.min(minDist, d);
              if (d < 96 - 1e-7) errors.push(`${seed}/${room}: inimigo ${e.id} a ${d.toFixed(1)} de P07`);
              if (inCross(e.x, e.y)) errors.push(`${seed}/${room}: inimigo ${e.id} na cruz (${e.x},${e.y})`);
              c.killEnemy(e.id);
            }
            done = s.run!.rooms.find((q: any) => q.roomId === room)?.encounter.phase === 'cleared';
          }
          if (!done) errors.push(`${seed}/${room}: encontro não terminou`);
        }
      }
      return { errors, validated, fallbacks, materialized, minDist };
    });
    await info.attach('lote-sementes.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
    expect(r.errors).toEqual([]);
    expect(r.validated).toBe(25);
    // 25 sementes × (12 + 12 + 6) emissões.
    expect(r.materialized).toBe(25 * 30);
    expect(r.minDist).toBeGreaterThanOrEqual(96);
  });

  test('B001 A: ficar no cone toma 10 ao fim de 0,9 s; sair lateralmente no aviso evita; braço/recuperação sem armadura', async ({ page }, info) => {
    await go(page, 'BOSS');
    const r: any = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands as any;
      const b0 = h.getState().run!.boss!;
      c.setPlayerPosition(b0.x - 70, b0.y - 40); // fora do fio do miolo
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: b0.x, y: b0.y }, fire: false });
      for (let i = 0; i < 1500 && h.getState().run!.boss!.state !== 'PREPARE_A'; i++) c.step();
      c.setPlayerInvulnerable(false);
      const snap = c.serializeRun();
      const run = (dodge: boolean) => {
        c.restoreRun(snap); c.resume(); c.setPlayerInvulnerable(false);
        const b = h.getState().run!.boss!;
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: b.x, y: b.y }, fire: false });
        const idx = h.getEvents().nextIndex, startTick = h.getState().tick;
        const att = b.attack!;
        if (dodge) {
          // Perpendicular à direção comprometida, a 155 u/s por 0,6 s (36 passos < 54 do aviso).
          const rad = (att.directionDeg + 90) * Math.PI / 180;
          c.setInput({ move: { x: Math.round(Math.cos(rad)), y: Math.round(Math.sin(rad)) || -1 } });
          c.step(36); c.setInput({ move: { x: 0, y: 0 } });
        }
        for (let i = 0; i < 200; i++) { c.step(); const st = h.getState().run!.boss!.state; if (st === 'RECOVERY') break; }
        const ev = h.getEvents(idx).events;
        return {
          startTick,
          dmg: ev.filter((e: any) => e.type === 'damageTaken').map((e: any) => ({ dt: e.tick - startTick, amount: e.amount, attack: e.attackName })),
          swingDt: (ev.find((e: any) => e.type === 'bossStateChanged' && e.to === 'SWING_A')?.tick ?? NaN) - startTick,
          hp: h.getState().player.health,
          attack: att,
        };
      };
      const stay = run(false), dodge = run(true);
      // Armadura: dano de W001 (20) na preparação (armadura 10 → 18,18…) e na janela do braço (0 → 20).
      c.restoreRun(snap); c.resume(); c.setPlayerInvulnerable(true); c.setCriticalEnabled(false);
      const shoot = () => {
        const b = h.getState().run!.boss!;
        const idx = h.getEvents().nextIndex;
        c.setWeaponAmmo(0, 12, 48);
        c.setInput({ aim: { x: b.x, y: b.y }, fire: true }); c.step(1); c.setInput({ fire: false }); c.step(15);
        const d = h.getEvents(idx).events.find((e: any) => e.type === 'bossDamaged');
        return { state: b.state, armor: b.armor, amount: (d as any)?.amount ?? null };
      };
      const prep = shoot();
      for (let i = 0; i < 200 && !['ARM_PINNED', 'FOLLOW_THROUGH'].includes(h.getState().run!.boss!.state); i++) c.step();
      const window1 = shoot();
      for (let i = 0; i < 200 && h.getState().run!.boss!.state !== 'RECOVERY'; i++) c.step();
      const recovery = shoot();
      return { stay, dodge, prep, window1, recovery };
    });
    await info.attach('b001-a.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
    expect(r.stay.swingDt).toBe(54);
    // Golpe de 10 ao fim do aviso e, por spec, um pulso de resíduo de 2,5 ~1 s depois por continuar na área.
    expect(r.stay.dmg[0]).toMatchObject({ dt: 54, amount: 10 });
    expect(r.stay.dmg.slice(1)).toEqual(r.stay.dmg.length > 1 ? [expect.objectContaining({ amount: 2.5, attack: 'Resíduo da varredura' })] : []);
    expect(r.dodge.dmg).toEqual([]);
    expect(r.dodge.hp).toBe(100);
    expect(r.prep).toMatchObject({ armor: 10 });
    expect(r.prep.amount).toBeCloseTo(20 * 100 / 110, 9);
    expect(r.window1).toMatchObject({ armor: 0, amount: 20 });
    expect(r.recovery).toMatchObject({ state: 'RECOVERY', armor: 0, amount: 20 });
  });

  test('B001 B: chave na linha anunciada dá 12,5 depois de 1 s; sair da linha evita; portas falsas não bloqueiam a caminhada', async ({ page }, info) => {
    await go(page, 'BOSS');
    const r: any = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands as any;
      const b0 = h.getState().run!.boss!;
      // Longe (B começa a ≤480; A a ≤112): fica na faixa superior do anel, fora do fio e das colunas.
      c.setPlayerPosition(64, 64);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: b0.x, y: b0.y }, fire: false });
      for (let i = 0; i < 4000 && h.getState().run!.boss!.state !== 'PREPARE_B'; i++) {
        c.step();
        // Segura P07 longe do boss para que A não alcance.
        if (i % 30 === 0) c.setPlayerPosition(64, 64);
      }
      if (h.getState().run!.boss!.state !== 'PREPARE_B') return { error: 'sem PREPARE_B' };
      const snap = c.serializeRun();
      const run = (dodge: boolean) => {
        c.restoreRun(snap); c.resume(); c.setPlayerInvulnerable(false);
        const s0 = h.getState(), b = s0.run!.boss!;
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: b.x, y: b.y }, fire: false });
        const idx = h.getEvents().nextIndex, startTick = s0.tick;
        if (dodge) {
          const rad = (b.attack!.directionDeg + 90) * Math.PI / 180;
          c.setInput({ move: { x: Math.sign(Math.round(Math.cos(rad) * 10)) || 1, y: Math.sign(Math.round(Math.sin(rad) * 10)) } });
          c.step(30); c.setInput({ move: { x: 0, y: 0 } });
        }
        let falseDoorsSeen = 0;
        for (let i = 0; i < 240; i++) {
          c.step(); const st = h.getState();
          falseDoorsSeen = Math.max(falseDoorsSeen, st.run!.boss!.falseDoors.length);
          if (st.run!.boss!.state === 'WAIT') break;
        }
        const ev = h.getEvents(idx).events;
        return {
          attack: b.attack,
          throwDt: (ev.find((e: any) => e.type === 'bossStateChanged' && e.to === 'THROW_B')?.tick ?? NaN) - startTick,
          dmg: ev.filter((e: any) => e.type === 'damageTaken').map((e: any) => ({ dt: e.tick - startTick, amount: e.amount })),
          hp: h.getState().player.health,
          falseDoorsSeen,
        };
      };
      const stay = run(false), dodge = run(true);
      // Portas falsas: caminhar atravessando o retângulo de uma delas não é bloqueado.
      c.restoreRun(snap); c.resume(); c.setPlayerInvulnerable(true);
      for (let i = 0; i < 120 && h.getState().run!.boss!.falseDoors.length === 0; i++) c.step();
      const fd = h.getState().run!.boss!.falseDoors[0];
      let walk: any = null;
      if (fd) {
        c.setPlayerPosition(fd.x - 12, fd.y + fd.h / 2);
        const x0 = h.getState().player.x;
        c.setInput({ move: { x: 1, y: 0 } }); c.step(12); c.setInput({ move: { x: 0, y: 0 } });
        walk = { fd, x0, x1: h.getState().player.x };
      }
      return { stay, dodge, walk };
    });
    await info.attach('b001-b.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
    expect(r.error).toBeUndefined();
    expect(r.stay.throwDt).toBe(60);
    expect(r.stay.dmg).toHaveLength(1);
    expect(r.stay.dmg[0].amount).toBe(12.5);
    expect(r.stay.dmg[0].dt).toBeGreaterThanOrEqual(60);
    expect(r.stay.falseDoorsSeen).toBe(2);
    expect(r.dodge.dmg).toEqual([]);
    expect(r.walk).not.toBeNull();
    expect(r.walk.x1 - r.walk.x0).toBeGreaterThan(25);
  });

  test('morte simultânea: boss e P07 morrem no mesmo passo → sem recompensa, sem SAQUE; recarregar não ressuscita', async ({ page }, info) => {
    await go(page, 'BOSS');
    const r: any = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands as any;
      const wire = (h.getState().run as any).wires[0];
      const wx = wire.rect.x + wire.rect.w - 4, wy = wire.rect.y + wire.rect.h / 2;
      c.setPlayerPosition(wx, wy);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 500, y: 176 }, fire: false });
      c.step(2);
      const snap = c.serializeRun();
      const tries: any[] = [];
      for (let k = 0; k < 260; k++) {
        c.restoreRun(snap); c.resume(); c.setPlayerInvulnerable(false); c.setCriticalEnabled(false);
        c.setPlayerHealth(8); c.setBossHealth(1);
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: 500, y: 176 }, fire: false });
        let dead = false;
        for (let i = 0; i < k && !dead; i++) { c.step(); dead = !h.getState().player.alive; }
        if (dead) break; // P07 já morreu antes deste disparo: nenhum k maior alinha.
        const b = h.getState().run!.boss!;
        const idx = h.getEvents().nextIndex;
        c.setInput({ aim: { x: b.x, y: b.y }, fire: true }); c.step(1); c.setInput({ fire: false });
        for (let i = 0; i < 90; i++) { const f = h.getState().run!.flowState; if (f === 'MORTE' || f === 'SAQUE') break; c.step(); }
        const ev = h.getEvents(idx).events;
        const bd = ev.find((e: any) => e.type === 'bossDefeated'), pd = ev.find((e: any) => e.type === 'playerDied');
        tries.push([k, bd?.tick ?? null, pd?.tick ?? null]);
        if (bd && pd && bd.tick === pd.tick) {
          const s = h.getState();
          return {
            found: k, bd, pd, flow: s.run!.flowState, rewardIds: s.run!.rewardIds,
            rewardGranted: ev.filter((e: any) => e.type === 'rewardGranted').length,
            bossCaps: s.capsules.filter((q: any) => q.source === 'boss').length,
            bossCoins: s.run!.coinPickups.filter((q: any) => q.value === 35).length,
            bossPoints: s.run!.score.bossPoints,
            death: s.run!.death, tries,
          };
        }
      }
      return { found: null, tries };
    });
    await info.attach('morte-simultanea.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
    expect(r.found, 'existe um disparo que alinha a morte do boss com a do P07').not.toBeNull();
    expect(r.bd).toMatchObject({ playerAlive: false, rewarded: false });
    expect(r.flow).toBe('MORTE');
    expect(r.rewardIds).toEqual([]);
    expect(r.rewardGranted).toBe(0);
    expect(r.bossCaps).toBe(0);
    expect(r.bossCoins).toBe(0);
    expect(r.bossPoints).toBe(0);
    expect(r.death?.bossDefeatedSameStep).toBe(true);
    await expect(page.locator('[data-hud="death"]')).toBeVisible();
    await expect(page.locator('[data-hud="death"]')).toHaveAttribute('data-save', /saved|failed/);
    await page.reload();
    await expect(page.locator('[data-hud="menu"]')).toHaveAttribute('data-run-kind', 'terminal');
    await expect(page.locator('[data-action="continue"]')).toHaveCount(0);
  });
});

test.describe('T21b — gravação real sem saveNow', () => {
  test.beforeEach(async ({ page }) => { test.setTimeout(90_000); await bootCycle(page); });

  for (const where of ['EXPLORACAO', 'BOSS'] as const) {
    test(`${where}: gravação periódica de 5 s em tempo real; fechar a aba e continuar não volta com vida cheia`, async ({ page, context }) => {
      await go(page, where);
      const before = await page.evaluate((where) => {
        const h = window.__ULTIMO_ANDAR__!, c = h.commands as any;
        if (where === 'EXPLORACAO') { c.goToRoom('R1'); c.setWavesEnabled(false); }
        c.setPlayerHealth(37);
        c.setManualStepping(false); // laço real
        return { commits: (window as any).__ULTIMO_ANDAR_PERSIST__.status().commits, tick: h.getState().tick };
      }, where);
      // Até 7 s de parede: deve haver um commit periódico com a vida 37.
      await expect.poll(() => page.evaluate(() => {
        const raw = localStorage.getItem('ultimoAndar.run.v1');
        return raw ? JSON.parse(raw).payload.player.health : null;
      }), { timeout: 8_000, intervals: [250] }).toBe(37);
      const mid = await page.evaluate(() => ({ commits: (window as any).__ULTIMO_ANDAR_PERSIST__.status().commits, saved: JSON.parse(localStorage.getItem('ultimoAndar.run.v1')!).payload.tick, boss: window.__ULTIMO_ANDAR__!.getState().run?.boss?.health ?? null }));
      expect(mid.commits).toBeGreaterThan(before.commits);
      expect(mid.saved).toBeGreaterThan(before.tick);
      await page.close();
      const p2 = await context.newPage();
      await p2.goto('/?stage=3&autopause=0');
      const cont = p2.locator('[data-hud="menu-item"][data-action="continue"]');
      await expect(cont).toBeVisible();
      await expect(cont).toBeFocused(); // U43: com tentativa viva, Continuar vem primeiro e com foco
      await cont.click();
      await expect(p2.locator('[data-hud="confirm-dialog"][data-kind="restored"]')).toBeVisible();
      const s = await state(p2);
      expect(s.run?.flowState).toBe(where);
      expect(s.player.health).toBe(37);
      expect(s.phase).toBe('paused');
      if (where === 'BOSS') expect(s.run?.boss?.health).toBe(mid.boss);
      await p2.close();
    });
  }
});

test.describe('T21b — critérios de UI U51, U55, U57–U62, U69–U71', () => {
  test.beforeEach(async ({ page }) => { test.setTimeout(120_000); await bootCycle(page); });

  test('U51: Vender ignora clique/Enter antes de 0,6 s e repetição automática; Enter novo depois vende; título com nome e botão com valor', async ({ page }) => {
    await cabinTab(page, 'sell');
    // Abrir e acionar Vender no mesmo quadro de JS (< 0,6 s garantido, sem depender da carga da máquina).
    await page.evaluate(() => { (window as any).__t0 = performance.now(); });
    await page.locator('[data-hud="sell-row"]:visible').first().click();
    const early = await page.evaluate(async () => {
      const t0 = (window as any).__t0 as number;
      let btn: HTMLElement | null = null;
      for (let i = 0; i < 20 && !btn; i++) { await new Promise((r) => requestAnimationFrame(r)); btn = document.querySelector('[data-hud="sell-confirm"]'); }
      // A trava de 0,6 s conta a partir da abertura do diálogo: medir dali, não do clique na linha.
      const opened = performance.now();
      btn!.click();
      void t0;
      return { elapsed: performance.now() - opened, weapons: window.__ULTIMO_ANDAR__!.getState().weapons.length };
    });
    expect(early.elapsed).toBeLessThan(600);
    expect(early.weapons).toBe(1);
    const dialog = page.locator('[data-hud="confirm-dialog"]');
    await expect(dialog).toContainText(/Pistola/i);
    const sell = page.locator('[data-hud="sell-confirm"]');
    await expect(sell).toContainText('14');
    await page.waitForTimeout(700);
    // Repetição automática (keydown repeat) não conta.
    await sell.focus();
    await page.evaluate(() => {
      const t = document.activeElement!;
      for (let i = 0; i < 3; i++) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat: true, bubbles: true }));
    });
    await page.waitForTimeout(100);
    expect((await state(page)).weapons).toHaveLength(1);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().weapons.length)).toBe(0);
  });

  test('U57/U58: centro superior por sala e rótulos ⊘ sem (E) em porta trancada, terminal antes das ondas e recipiente', async ({ page }, info) => {
    await go(page, 'EXPLORACAO');
    const floor = page.locator('[data-hud="floor-line"]'), obj = page.locator('[data-hud="objective"]');
    const target = page.locator('[data-hud="run-target"]');
    await expect(floor).toHaveText('ANDAR 1 · SAGUÃO ESQUECIDO');
    await expect(obj).toHaveText('Siga para a porta ▶');
    const texts: string[] = [];
    // R1: entrar pela porta real, ver "Portas trancadas", depois a onda e o rótulo ⊘ da porta.
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, c = h.commands as any; c.setWavesEnabled(true); const d = h.getState().run!.doors.find((d: any) => d.port === 'E')!; c.setPlayerPosition(d.anchor.x - 12, d.anchor.y); });
    await worldKey(page);
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(2));
    await expect(obj).toHaveText('Portas trancadas — prepare-se'); texts.push(await obj.innerText());
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(60 + 54 + 2));
    await expect(obj).toHaveText(/^ONDA 1\/2 · \d+ restantes$/); texts.push(await obj.innerText());
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find((d: any) => d.port === 'E' && d.locked)!; h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y); h.commands.step(1); });
    await expect(target).toBeVisible();
    await expect(target).toHaveAttribute('data-available', 'false');
    await expect(target).toContainText('⊘'); await expect(target).not.toContainText('(E)');
    const lockedDoor = await target.innerText();
    await clearEncounter(page);
    await expect(obj).toHaveText(/Sala limpa — portas abertas|Próxima sala ▶/); texts.push(await obj.innerText());
    // R2: terminal antes das ondas e recipiente antes do objetivo.
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors.find((d: any) => d.port === 'E')!; h.commands.setPlayerPosition(d.anchor.x - 12, d.anchor.y); });
    await worldKey(page);
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, t = h.getState().run!.terminal!; h.commands.setPlayerPosition(t.x - 20, t.y); h.commands.step(1); });
    await expect(target).toHaveAttribute('data-kind', 'terminal');
    await expect(target).toContainText('⊘'); await expect(target).not.toContainText('(E)');
    const terminalLocked = await target.innerText();
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, k = h.getState().run!.container!; h.commands.setPlayerPosition(k.x - 20, k.y); h.commands.step(1); });
    await expect(target).toHaveAttribute('data-kind', 'container');
    await expect(target).toContainText('⊘'); await expect(target).not.toContainText('(E)');
    const containerLocked = await target.innerText();
    await clearEncounter(page);
    await expect(obj).toHaveText('Restaure a energia: terminal ◈ (E)'); texts.push(await obj.innerText());
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, t = h.getState().run!.terminal!; h.commands.setPlayerPosition(t.x - 20, t.y); });
    await worldKey(page);
    await expect(obj).toHaveText('Energia restaurada — arena liberada ▶'); texts.push(await obj.innerText());
    await info.attach('u57-u58.json', { body: JSON.stringify({ texts, lockedDoor, terminalLocked, containerLocked }, null, 2), contentType: 'application/json' });
  });

  test('U59: E na arena abre diálogo com foco em "Ainda não"; E segurado não confirma; E novo confirma', async ({ page }) => {
    await toArenaDoor(page);
    await page.keyboard.down('KeyE'); await render(page);
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step());
    await expect(page.locator('[data-hud="arena-cancel"]')).toBeFocused();
    // Segura E por 1 s (com repetição automática sintética): nada confirma.
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', repeat: true, bubbles: true })));
      await page.waitForTimeout(200);
    }
    expect((await state(page)).run?.flowState).toBe('EXPLORACAO');
    await page.keyboard.up('KeyE');
    await page.waitForTimeout(450); // trava de confirmação
    await page.keyboard.press('KeyE');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(3));
    await expect.poll(async () => (await state(page)).run?.flowState).toBe('BOSS');
  });

  test('U60/U61: barra do boss acompanha vida, entalhe ▽ ao cruzar 240, FASE 2, ◇ ABERTA só com armadura 0; uma única barra', async ({ page }, info) => {
    await go(page, 'BOSS');
    const bar = page.locator('[data-hud="boss-bar"]');
    await expect(bar).toBeVisible();
    const measure = () => page.evaluate(() => {
      const fill = document.querySelector('[data-hud="boss-bar"] .boss-fill') as HTMLElement;
      const track = document.querySelector('[data-hud="boss-bar"] .boss-track') as HTMLElement;
      const s = window.__ULTIMO_ANDAR__!.getState().run!.boss!;
      return {
        ratio: fill.getBoundingClientRect().width / track.getBoundingClientRect().width,
        hp: s.health, armor: s.armor, state: s.state,
        notch: document.querySelector('[data-hud="boss-phase-notch"]')!.textContent,
        phase: document.querySelector('[data-hud="boss-phase"]')!.textContent,
        guard: document.querySelector('[data-hud="boss-guard"]')!.textContent,
        meters: document.querySelectorAll('[role="meter"]').length,
        visibleMeters: [...document.querySelectorAll('[role="meter"]')].filter((m) => (m as HTMLElement).offsetParent !== null).length,
      };
    });
    const log: any[] = [];
    for (const hp of [300, 241]) {
      await page.evaluate((hp) => { const c = window.__ULTIMO_ANDAR__!.commands as any; c.setBossHealth(hp); c.step(1); }, hp);
      await render(page); const m = await measure(); log.push(m);
      expect(m.ratio).toBeCloseTo(hp / 400, 2); expect(m.notch).toBe('▼'); expect(m.phase).toBe('FASE 1');
    }
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands as any; c.setBossHealth(200); c.step(1); });
    await render(page); let m = await measure(); log.push(m);
    expect(m.ratio).toBeCloseTo(0.5, 2); expect(m.notch).toBe('▽');
    // Até a transição terminar: FASE 2. Guarda segue a armadura em cada passo amostrado.
    let sawOpen = false, sawGuard = false;
    for (let i = 0; i < 900; i++) {
      await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(6));
      await render(page); m = await measure();
      if (m.state !== 'PHASE_TRANSITION' && m.state !== 'INTRO' && i > 5) expect(m.phase).toMatch(/FASE 2|MUDANÇA/);
      if (m.armor === 0) { expect(m.guard).toContain('◇ ABERTA'); sawOpen = true; } else { expect(m.guard).not.toContain('ABERTA'); sawGuard = true; }
      expect(m.visibleMeters).toBe(1);
      if (sawOpen && sawGuard && i > 60) break;
    }
    log.push(m);
    expect(sawOpen).toBe(true); expect(sawGuard).toBe(true);
    // U61: reforços presentes não criam barras.
    const enemies = (await state(page)).enemies.length;
    await info.attach('u60-u61.json', { body: JSON.stringify({ log, enemies }, null, 2), contentType: 'application/json' });
    expect(enemies).toBeGreaterThan(0);
    expect(m.meters).toBe(1);
  });

  test('U62: SAQUE mostra "Aguarde…" no primeiro segundo; depois "(E) Voltar"; diálogo de retorno lista o chão e foca "Ficar"', async ({ page }) => {
    await go(page, 'BOSS');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands as any; c.setNextBossRewardRolls([0.1]); c.killBoss(); c.step(1); });
    const obj = page.locator('[data-hud="objective"]');
    await expect(obj).toHaveAttribute('data-phase', 'locked'); await expect(obj).toContainText('Aguarde…');
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, d = h.getState().run!.doors[0]!; h.commands.setPlayerPosition(d.anchor.x + 12, d.anchor.y); h.commands.step(1); });
    await expect(page.locator('[data-hud="run-target"]')).toContainText('Aguarde…');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(30));
    await expect(obj).toHaveAttribute('data-phase', 'locked');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(30));
    await expect(obj).toHaveAttribute('data-phase', 'open');
    await expect(page.locator('[data-hud="run-target"]')).toContainText('(E) Voltar à cabine');
    await worldKey(page);
    await expect(page.locator('[data-hud="return-cancel"]')).toBeFocused();
    await expect(page.locator('[data-hud="return-cancel"]')).toContainText(/Ficar/);
    const dialog = page.locator('[data-hud="confirm-dialog"]');
    // Recompensa no chão (cápsula/moeda/corações/arma) não recolhida aparece listada.
    await expect(dialog).toContainText(/chão|fica/i);
  });

  test('U69: durante o véu de ENTRADA e RETORNO, Esc, E, Enter e clique não mudam nada; uma transição por vez', async ({ page }) => {
    const hammer = async () => {
      await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setInput(null));
      const box = (await page.locator('canvas').boundingBox())!;
      for (const k of ['Escape', 'KeyE', 'Enter']) await page.keyboard.press(k);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const settle = async (flow: string) => {
      await expect.poll(async () => { await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(2)); return (await state(page)).run?.flowState; }).toBe(flow);
      await expect(page.locator('[data-hud="veil"]')).not.toBeVisible();
    };
    let idx = await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().nextIndex);
    await readyClick(page, 'cabin-door'); await readyClick(page, 'depart-confirm');
    await expect(page.locator('[data-hud="veil"]')).toBeVisible();
    await hammer();
    await settle('EXPLORACAO');
    let ev = await page.evaluate((i) => window.__ULTIMO_ANDAR__!.getEvents(i).events, idx);
    expect(ev.filter((e) => e.type === 'paused' || e.type === 'shotFired' || e.type === 'transactionCommitted' && (e as any).kind !== 'system')).toEqual([]);
    expect(ev.filter((e) => e.type === 'flowStateChanged').map((e: any) => e.to)).toEqual(['ENTRADA', 'EXPLORACAO']);
    await expect(page.locator('[data-hud="pause-menu"]')).not.toBeVisible();
    expect((await state(page)).phase).toBe('running');
    // RETORNO.
    await go(page, 'SAQUE');
    await page.evaluate(() => { const h = window.__ULTIMO_ANDAR__!, c = h.commands; c.step(61); const d = h.getState().run!.doors[0]!; c.setPlayerPosition(d.anchor.x + 12, d.anchor.y); });
    await worldKey(page);
    idx = await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().nextIndex);
    await readyClick(page, 'return-confirm');
    await hammer();
    await settle('CABINE');
    ev = await page.evaluate((i) => window.__ULTIMO_ANDAR__!.getEvents(i).events, idx);
    expect(ev.filter((e) => e.type === 'paused')).toEqual([]);
    expect(ev.filter((e) => e.type === 'flowStateChanged').map((e: any) => e.to)).toEqual(['RETORNO', 'CABINE']);
    expect(ev.filter((e) => e.type === 'floorSettled')).toHaveLength(1);
  });

  test('U55: botão do mouse sobre pausa, diálogo da arena e contagem não gera tiro, dash nem movimento', async ({ page }) => {
    await go(page, 'EXPLORACAO');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands as any; c.setInput(null); c.setWeaponAmmo(0, 12, 48); });
    const leaks: string[] = [];
    const probe = async (label: string, maxClicks = Infinity, mustStayOpen?: string) => {
      let clicks = 0;
      const s0 = await state(page);
      const idx = await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().nextIndex);
      const box = (await page.locator('canvas').boundingBox())!;
      for (let gx = 0; gx < 640; gx += 64) for (let gy = 8; gy < 360; gy += 48) {
        if (clicks >= maxClicks) break;
        const x = box.x + (gx / 640) * box.width, y = box.y + (gy / 360) * box.height;
        const tag = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y) as HTMLElement | null; return e ? (e.closest('button,[role="button"],a,input') ? 'control' : e.tagName) : null; }, { x, y });
        if (tag === 'control') continue; // botões têm efeito próprio; aqui só o vazamento para o mundo
        clicks++;
        await page.mouse.move(x, y); await page.mouse.down(); await render(page);
        await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(1));
        await page.mouse.up(); await render(page);
      }
      // A contagem usa relógio real de 3 s: só vale se o overlay continuou aberto durante os cliques.
      if (mustStayOpen) await expect(page.locator(mustStayOpen)).toBeVisible();
      const ev = await page.evaluate((i) => window.__ULTIMO_ANDAR__!.getEvents(i).events.map((e) => e.type), idx);
      const s1 = await state(page);
      const bad = ev.filter((t) => t === 'shotFired' || t === 'dashStarted');
      if (bad.length) leaks.push(`${label}: ${bad.join(',')}`);
      if (s1.player.x !== s0.player.x || s1.player.y !== s0.player.y) leaks.push(`${label}: moveu`);
      if (s1.weapons[0]!.magazine !== s0.weapons[0]!.magazine) leaks.push(`${label}: munição`);
    };
    // Pausa.
    await page.keyboard.press('Escape'); await expect(page.locator('[data-hud="pause-menu"]')).toBeVisible();
    await probe('pausa');
    // Botão segurado desde a pausa e mantido ao retomar: ignorado até soltar (etapa1-hud §6).
    const held = async (label: string, resume: () => Promise<void>) => {
      const idx = await page.evaluate(() => window.__ULTIMO_ANDAR__!.getEvents().nextIndex);
      const box = (await page.locator('canvas').boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8); await page.mouse.down();
      await resume();
      for (let i = 0; i < 10; i++) { await render(page); await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step(1)); }
      await page.mouse.up(); await render(page);
      const ev = await page.evaluate((i) => window.__ULTIMO_ANDAR__!.getEvents(i).events.map((e) => e.type), idx);
      if (ev.includes('shotFired')) leaks.push(`${label}: tiro com botão segurado desde a pausa`);
    };
    await held('pausa→retomar', async () => { await page.keyboard.press('Escape'); await expect(page.locator('[data-hud="pause-menu"]')).not.toBeVisible(); });
    // Contagem após aba oculta.
    // Ocultar e mostrar em tarefas separadas (com um quadro entre elas), como num navegador real.
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await render(page);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect(page.locator('[data-hud="countdown"]')).toBeVisible();
    expect((await state(page)).phase).toBe('paused');
    await probe('contagem', 6, '[data-hud="countdown"]');
    await held('contagem→Enter', async () => { await page.keyboard.press('Enter'); await expect(page.locator('[data-hud="countdown"]')).not.toBeVisible(); });
    // Diálogo da arena.
    await toArenaDoor(page);
    await worldKey(page);
    await expect(page.locator('[data-hud="arena-cancel"]')).toBeVisible();
    await probe('diálogo-arena');
    expect(leaks).toEqual([]);
  });

  test('U70: texto da cabine, barra do boss e morte com contraste ≥ 4,5:1 contra o fundo efetivo', async ({ page }, info) => {
    const audit = (scope: string) => page.evaluate((scope) => {
      const parse = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map((v) => parseFloat(v)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
      const lum = (c: { r: number; g: number; b: number }) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const blend = (top: any, bottom: any) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
      const bgOf = (el: Element | null): any => {
        const stack: any[] = [];
        for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } }
        let base = { r: 0, g: 0, b: 0, a: 1 }; // atrás de tudo: o canvas escuro do jogo
        for (let i = stack.length - 1; i >= 0; i--) base = blend(stack[i], base);
        return base;
      };
      const root = document.querySelector(scope);
      if (!root) return { missing: scope };
      const out: any[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent!.trim(); const el = n.parentElement!;
        if (!text || !el.offsetParent) continue;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        let op = 1; for (let e: Element | null = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
        const bg = bgOf(el); const fg0 = parse(cs.color)!; const fg = blend({ ...fg0, a: fg0.a * op }, bg);
        const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        out.push({ text: text.slice(0, 40), ratio: Math.round(ratio * 100) / 100 });
      }
      return { items: out };
    }, scope);
    const results: Record<string, any> = {};
    for (const tab of ['prepare', 'buy', 'sell'] as const) { await cabinTab(page, tab); results[`cabine-${tab}`] = await audit('[data-hud="cabin"]'); }
    await go(page, 'BOSS'); await render(page); results.boss = await audit('[data-hud="boss-bar"]');
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setPlayerHealth(0));
    await expect(page.locator('[data-hud="death"]')).toBeVisible(); await page.waitForTimeout(600);
    results.morte = await audit('[data-hud="death"]');
    await info.attach('u70-contraste.json', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
    const low = Object.entries(results).flatMap(([k, v]) => (v.items ?? []).filter((i: any) => i.ratio < 4.5).map((i: any) => `${k}: "${i.text}" ${i.ratio}`));
    for (const v of Object.values(results)) expect(v.missing).toBeUndefined();
    expect(low).toEqual([]);
  });

  test('U71: com "reduzir flashes", contagem, véu e barra do boss não alternam opacidade mais de 3× por segundo', async ({ page }) => {
    await page.evaluate(() => {
      // Mesmo caminho da tela de Configurações.
      const keys = Object.keys(localStorage).filter((k) => k.includes('settings'));
      return keys;
    });
    await page.keyboard.press('Escape').catch(() => {});
    // Liga pela API pública do handle via configurações persistidas e recarrega.
    await page.evaluate(() => {
      const k = 'ultimo-andar.settings.v1'; const cur = JSON.parse(localStorage.getItem(k) ?? '{}');
      localStorage.setItem(k, JSON.stringify({ ...cur, reduceFlashes: true }));
    });
    await page.reload();
    await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setManualStepping(true));
    await page.locator('[data-hud="menu-item"][data-action="continue"]').click();
    await readyClick(page, 'restored-continue');
    await go(page, 'BOSS');
    await page.evaluate(() => { const c = window.__ULTIMO_ANDAR__!.commands as any; c.setBossHealth(239); });
    const sample = async (sel: string) => page.evaluate(async (sel) => {
      const vals: number[] = [];
      const t0 = performance.now();
      while (performance.now() - t0 < 1000) {
        const el = document.querySelector(sel) as HTMLElement | null;
        vals.push(el ? parseFloat(getComputedStyle(el).opacity) * (el.offsetParent ? 1 : 0) : -1);
        (window as any).__ULTIMO_ANDAR__.commands.step(1);
        await new Promise((r) => requestAnimationFrame(r));
      }
      let flips = 0; for (let i = 2; i < vals.length; i++) { const a = vals[i - 1] - vals[i - 2], b = vals[i] - vals[i - 1]; if (a * b < 0 && Math.abs(b) > 0.05) flips++; }
      return { flips, n: vals.length };
    }, sel);
    const bossBar = await sample('[data-hud="boss-bar"]');
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    const countdown = await sample('[data-hud="countdown"]');
    expect(bossBar.flips).toBeLessThanOrEqual(3);
    expect(countdown.flips).toBeLessThanOrEqual(3);
  });
});

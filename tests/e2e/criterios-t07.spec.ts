/// <reference lib="dom" />
// T07 — critérios da Etapa 1 que as specs herdadas não cobriam ou cobriam de forma fraca.
// Tudo roda dentro da página, pelo gancho window.__ULTIMO_ANDAR__ em passo manual (60 Hz determinístico).
import { test, expect } from '@playwright/test';
import { setupGame } from './helpers';

test.describe('T07 — critérios complementares', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
  });

  test('8 movimentos × 16 rumos: velocidade igual, pernas, tronco e tiro seguem a mira', async ({ page }) => {
    const errors = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const errs: string[] = [];
      const moves = [
        [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
      ];
      const expectedStep = 155 / 60;
      for (let m = 0; m < 8; m++) {
        const [mx, my] = moves[m];
        for (let s = 0; s < 16; s++) {
          const deg = s * 22.5;
          const rad = (deg * Math.PI) / 180;
          c.setPlayerPosition(300, 176);
          c.setWeaponAmmo(0, 12, 48);
          c.step(20); // cadência anterior zerada
          const aim = { x: 300 + Math.cos(rad) * 150, y: 176 + Math.sin(rad) * 150 };
          c.setInput({ move: { x: mx, y: my }, aim, fire: false });
          c.step(1);
          const p0 = h.getState().player;
          c.step(6);
          const p1 = h.getState().player;
          const speed = Math.hypot(p1.x - p0.x, p1.y - p0.y) / 6;
          if (Math.abs(speed - expectedStep) > 1e-6) errs.push(`m${m} s${s}: passo ${speed} ≠ ${expectedStep}`);
          const dirX = (p1.x - p0.x) / (speed * 6);
          const dirY = (p1.y - p0.y) / (speed * 6);
          const n = Math.hypot(mx, my);
          if (Math.abs(dirX - mx / n) > 1e-6 || Math.abs(dirY - my / n) > 1e-6) errs.push(`m${m} s${s}: direção do movimento errada`);
          if (p1.legsDirection !== m) errs.push(`m${m} s${s}: pernas ${p1.legsDirection}`);
          if (p1.aimSector !== s) errs.push(`m${m} s${s}: tronco ${p1.aimSector}`);
          const idx = h.getEvents().nextIndex;
          // Mira recalculada a partir dos pés atuais.
          const aim2 = { x: p1.x + Math.cos(rad) * 150, y: p1.y + Math.sin(rad) * 150 };
          c.setInput({ aim: aim2, fire: true });
          c.step(1);
          c.setInput({ move: { x: 0, y: 0 }, fire: false });
          const shots = h.getEvents(idx).events.filter((e: any) => e.type === 'shotFired');
          if (shots.length !== 1) {
            errs.push(`m${m} s${s}: ${shots.length} shotFired`);
            continue;
          }
          const shot = shots[0];
          const diff = ((shot.angleDeg - deg + 540) % 360) - 180;
          if (Math.abs(diff) > 1e-6) errs.push(`m${m} s${s}: ângulo do tiro ${shot.angleDeg} ≠ ${deg}`);
          const st = h.getState();
          const proj = st.projectiles.find((p: any) => p.activationId === shot.activationId);
          if (!proj) errs.push(`m${m} s${s}: projétil ausente`);
          else {
            const pdiff = ((proj.angleDeg - deg + 540) % 360) - 180;
            if (Math.abs(pdiff) > 1e-6) errs.push(`m${m} s${s}: projétil a ${proj.angleDeg}`);
          }
          // Cano no fallback pés(do passo do tiro) + mira × 16: distância 16 da posição de antes do passo, ±1 passo de movimento.
          const md = Math.hypot(shot.muzzle.x - p1.x, shot.muzzle.y - p1.y);
          if (Math.abs(md - 16) > expectedStep + 1e-6) errs.push(`m${m} s${s}: cano a ${md} dos pés`);
          const st2 = c.step(20);
          if (st2.weapons[0].magazine + st2.weapons[0].reserve !== 12 + 48 - 1) errs.push(`m${m} s${s}: munição total ${st2.weapons[0].magazine + st2.weapons[0].reserve}`);
        }
      }
      return errs;
    });
    expect(errors).toEqual([]);
  });

  test('histerese na passagem 359° → 0° e vetor do tiro contínuo dentro da histerese', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const at = (deg: number) => {
        const rad = (deg * Math.PI) / 180;
        c.setAim(300 + Math.cos(rad) * 100, 176 + Math.sin(rad) * 100);
        c.step(1);
        return h.getState().player;
      };
      c.setPlayerPosition(300, 176);
      c.setInput({ move: { x: 0, y: 0 }, fire: false });
      const out: Record<string, number> = {};
      out.s0 = at(0).aimSector;
      out.s346_75 = at(-13.25).aimSector; // 346,75° ainda é setor 0
      out.s346_70 = at(-13.3).aimSector; // passa para 15
      out.s9_25back = at(-22.5 + 13.25).aimSector; // -9,25° → volta? permanece 15 até 350,75
      out.s350_8 = at(-9.2).aimSector; // ultrapassou o limite do setor 15 → 0
      // Tiro dentro da histerese: setor 0, mira 12°, projétil a 12°.
      at(0);
      const p = at(12);
      const idx = h.getEvents().nextIndex;
      c.setInput({ fire: true });
      c.step(1);
      c.setInput({ fire: false });
      const shot = h.getEvents(idx).events.find((e: any) => e.type === 'shotFired');
      out.hystSector = p.aimSector;
      out.shotAngle = shot ? shot.angleDeg : NaN;
      return out;
    });
    expect(r.s0).toBe(0);
    expect(r.s346_75).toBe(0);
    expect(r.s346_70).toBe(15);
    expect(r.s9_25back).toBe(15);
    expect(r.s350_8).toBe(0);
    expect(r.hystSector).toBe(0);
    expect(r.shotAngle).toBeCloseTo(12, 6);
  });

  test('tiro colado em parede em 16 rumos, quatro faces e borda: nada nasce ou passa do outro lado', async ({ page }) => {
    const errors = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const R = 9;
      const E = 0.02;
      // Parede interna norte: x 320…352, y 64…128 (tiles 10,2–3). Borda oeste: x 0…32.
      const wall = { x0: 320, y0: 64, x1: 352, y1: 128 };
      const cases = [
        { name: 'interna-oeste', x: wall.x0 - R - E, y: 96, box: wall },
        { name: 'interna-leste', x: wall.x1 + R + E, y: 96, box: wall },
        { name: 'interna-sul', x: 336, y: wall.y1 + R + E, box: wall },
        { name: 'borda-oeste', x: 32 + R + E, y: 176, box: { x0: -1000, y0: -1000, x1: 32, y1: 2000 } },
        { name: 'borda-norte', x: 200, y: 32 + R + E, box: { x0: -1000, y0: -1000, x1: 2000, y1: 32 } },
      ];
      const segHitsBox = (ax: number, ay: number, bx: number, by: number, b: any) => {
        let t0 = 0;
        let t1 = 1;
        const dx = bx - ax;
        const dy = by - ay;
        const clip = (p: number, q: number) => {
          if (p === 0) return q >= 0;
          const r = q / p;
          if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
          return true;
        };
        return clip(-dx, ax - b.x0) && clip(dx, b.x1 - ax) && clip(-dy, ay - b.y0) && clip(dy, b.y1 - ay) && t0 < t1;
      };
      const inside = (x: number, y: number, b: any) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
      const errs: string[] = [];
      let blockedTotal = 0;
      for (const k of cases) {
        for (let s = 0; s < 16; s++) {
          for (const slot of [0, 2]) { // W001 (1 projétil) e W003 (6 pellets abertos ±25°)
            c.restart();
            c.setWavesEnabled(false);
            c.clearEnemies();
            if (!c.setPlayerPosition(k.x, k.y)) { errs.push(`${k.name}: posição recusada`); continue; }
            c.action(slot === 0 ? 'weapon-1' : 'weapon-3');
            c.step(1);
            // Alvo do outro lado: se algo atravessar e acertar, aparece como enemyDamaged.
            const st0 = h.getState();
            const w0 = st0.weapons[slot];
            const total0 = w0.magazine + w0.reserve;
            const rad = (s * 22.5 * Math.PI) / 180;
            const idx = h.getEvents().nextIndex;
            c.setInput({ move: { x: 0, y: 0 }, aim: { x: k.x + Math.cos(rad) * 200, y: k.y + Math.sin(rad) * 200 }, fire: true });
            c.step(1);
            c.setInput({ fire: false });
            const prev = new Map<number, { x: number; y: number }>();
            for (let i = 0; i < 45; i++) {
              const sn = h.getState();
              for (const p of sn.projectiles) {
                const a = prev.get(p.id) ?? { x: k.x, y: k.y };
                if (inside(p.x, p.y, k.box) || segHitsBox(a.x, a.y, p.x, p.y, k.box)) errs.push(`${k.name} s${s} slot${slot}: projétil ${p.id} na/através da parede em (${p.x.toFixed(2)},${p.y.toFixed(2)})`);
                prev.set(p.id, { x: p.x, y: p.y });
              }
              if (sn.projectiles.length === 0 && i > 0) break;
              c.step(1);
            }
            const ev = h.getEvents(idx).events;
            const fired = ev.filter((e: any) => e.type === 'shotFired').length;
            const blocked = ev.filter((e: any) => e.type === 'shotBlockedByWall').length;
            blockedTotal += blocked;
            if (fired + blocked !== 1) errs.push(`${k.name} s${s} slot${slot}: fired=${fired} blocked=${blocked}`);
            const w1 = h.getState().weapons[slot];
            if (w1.magazine + w1.reserve !== total0 - fired) errs.push(`${k.name} s${s} slot${slot}: munição ${total0}→${w1.magazine + w1.reserve} com fired=${fired}`);
            for (const e of ev) {
              if (e.type === 'shotFired' && segHitsBox(k.x, k.y, e.muzzle.x, e.muzzle.y, k.box)) errs.push(`${k.name} s${s}: cano atrás da parede`);
            }
          }
        }
      }
      return { errs, blockedTotal };
    });
    expect(errors.errs).toEqual([]);
    // Pelo menos os rumos voltados para a parede foram bloqueados antes da emissão.
    expect(errors.blockedTotal).toBeGreaterThan(0);
  });

  test('dash em corpo inimigo e sem movimento usa a mira; carga gasta mesmo com dash nulo contra parede', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const out: any = {};
      // Sem movimento: direção = mira (sul).
      c.setPlayerPosition(300, 176);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 300 }, fire: false });
      c.step(1);
      let idx = h.getEvents().nextIndex;
      c.action('dash');
      c.step(12);
      out.aimDash = h.getEvents(idx).events.find((e: any) => e.type === 'dashStarted');
      out.afterAim = h.getState().player;
      // Contra a borda oeste, dash para oeste: deslocamento 0, carga gasta.
      c.setDashCharges(2);
      c.setPlayerPosition(32 + 9 + 0.02, 176);
      c.setInput({ move: { x: -1, y: 0 } });
      idx = h.getEvents().nextIndex;
      c.action('dash');
      c.step(1);
      out.wallDash = h.getEvents(idx).events.find((e: any) => e.type === 'dashStarted');
      out.wallCharges = h.getState().player.dashCharges;
      out.wallDashing = h.getState().player.dashing;
      c.step(12);
      c.setInput({ move: { x: 0, y: 0 } });
      // Corpo inimigo congelado em (300,176): dash leste a partir de 250 atravessa e termina livre.
      c.setDashCharges(2);
      c.setPlayerPosition(250, 176);
      const id = c.spawnEnemy(290, 176, { frozen: true });
      c.setInput({ move: { x: 1, y: 0 } });
      idx = h.getEvents().nextIndex;
      c.action('dash');
      c.step(1);
      c.setInput({ move: { x: 0, y: 0 } });
      c.step(12);
      out.bodyDash = h.getEvents(idx).events.find((e: any) => e.type === 'dashStarted');
      const st = h.getState();
      const en = st.enemies.find((e: any) => e.id === id);
      out.bodyGap = Math.hypot(st.player.x - en.x, st.player.y - en.y) - st.player.radius - en.radius;
      out.bodyEndX = st.player.x;
      return out;
    });
    expect(r.aimDash).toBeTruthy();
    expect(r.aimDash.to.x).toBeCloseTo(300, 6);
    expect(r.aimDash.to.y).toBeGreaterThan(176);
    expect(r.wallDash).toBeTruthy();
    expect(r.wallDash.to.x).toBeCloseTo(r.wallDash.from.x, 1);
    expect(r.wallCharges).toBe(1);
    expect(r.wallDashing).toBe(true);
    expect(r.bodyDash).toBeTruthy();
    expect(r.bodyEndX).toBeGreaterThan(290);
    expect(r.bodyGap).toBeGreaterThanOrEqual(0);
  });

  test('recarga 3/7 interrompida conserva; repetida e concluída vai a 10/0; W003 idem', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      c.setPlayerPosition(300, 176);
      c.setWeaponAmmo(0, 3, 7);
      c.setWeaponAmmo(2, 1, 4);
      const log: string[] = [];
      const ammo = (s: number) => { const w = h.getState().weapons[s]; return `${w.magazine}/${w.reserve}`; };
      c.action('reload'); c.step(40); c.action('weapon-2'); c.step(1);
      log.push(ammo(0)); // troca
      c.action('weapon-1'); c.step(90);
      log.push(ammo(0)); // trocar de volta não restaura nada nem conclui
      c.action('reload'); c.step(40); c.action('dash'); c.step(15);
      log.push(ammo(0)); // dash
      const idx = h.getEvents().nextIndex;
      c.action('reload'); c.step(70);
      log.push(ammo(0)); // concluída
      const done = h.getEvents(idx).events.filter((e: any) => e.type === 'reloadCompleted');
      log.push(String(done.length), String(done[0]?.transferred));
      // W003 (slot 2) 1/4: interrompida por troca, depois concluída → 5/0.
      c.action('weapon-3'); c.step(1);
      c.action('reload'); c.step(50); c.action('weapon-1'); c.step(1);
      log.push(ammo(2));
      c.action('weapon-3'); c.step(1); c.action('reload'); c.step(100);
      log.push(ammo(2));
      return log;
    });
    expect(r).toEqual(['3/7', '3/7', '3/7', '10/0', '1', '7', '1/4', '5/0']);
  });

  test('disparo segurado esvazia o carregador: cada ativação custa 1, bloqueado vazio, sem recarga automática', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const out: any[] = [];
      for (const slot of [0, 1, 2]) {
        c.restart(); c.setWavesEnabled(false); c.clearEnemies();
        c.setPlayerPosition(100, 176);
        c.action(['weapon-1', 'weapon-2', 'weapon-3'][slot]); c.step(1);
        const w0 = h.getState().weapons[slot];
        const idx = h.getEvents().nextIndex;
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: 600, y: 176 }, fire: true });
        c.step(60 * 8);
        c.setInput({ fire: false });
        const ev = h.getEvents(idx).events;
        const fired = ev.filter((e: any) => e.type === 'shotFired');
        const w1 = h.getState().weapons[slot];
        out.push({
          slot,
          fired: fired.length,
          cap: w0.magazineCapacity,
          before: w0.magazine + w0.reserve,
          after: w1.magazine + w1.reserve,
          mag: w1.magazine,
          reserve: w1.reserve,
          reserve0: w0.reserve,
          pellets: fired.map((e: any) => e.projectiles),
          reloads: ev.filter((e: any) => e.type === 'reloadStarted').length,
        });
      }
      return out;
    });
    for (const w of r) {
      expect(w.fired).toBe(w.cap);
      expect(w.after).toBe(w.before - w.fired);
      expect(w.mag).toBe(0);
      expect(w.reserve).toBe(w.reserve0);
      expect(w.reloads).toBe(0);
      expect(new Set(w.pellets)).toEqual(new Set([w.slot === 2 ? 6 : 1]));
    }
  });

  test('W002 perfura dois E001: 48 + 28,8, um gasto, uma cápsula por morto', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      c.setCriticalEnabled(false);
      c.setPlayerPosition(100, 176);
      c.action('weapon-2'); c.step(1);
      const a = c.spawnEnemy(160, 176, { health: 100, frozen: true });
      const b = c.spawnEnemy(220, 176, { health: 100, frozen: true });
      const d = c.spawnEnemy(280, 176, { health: 100, frozen: true });
      const idx = h.getEvents().nextIndex;
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 400, y: 176 }, fire: true });
      c.step(1); c.setInput({ fire: false }); c.step(40);
      const dmg = h.getEvents(idx).events.filter((e: any) => e.type === 'enemyDamaged').map((e: any) => [e.enemyId, e.amount]);
      const w = h.getState().weapons[1];
      // Matar dois alvos de 20 com um único tiro W002.
      c.clearEnemies();
      const x = c.spawnEnemy(160, 176, { frozen: true });
      const y = c.spawnEnemy(220, 176, { frozen: true });
      c.step(50);
      const idx2 = h.getEvents().nextIndex;
      c.setInput({ fire: true }); c.step(1); c.setInput({ fire: false }); c.step(40);
      const ev2 = h.getEvents(idx2).events;
      return {
        ids: [a, b, d], dmg, mag: w.magazine,
        died: ev2.filter((e: any) => e.type === 'enemyDied').map((e: any) => e.enemyId).sort(),
        caps: ev2.filter((e: any) => e.type === 'capsuleSpawned').map((e: any) => e.enemyId).sort(),
        xy: [x, y].sort(),
      };
    });
    expect(r.dmg).toEqual([[r.ids[0], 48], [r.ids[1], expect.closeTo(28.8, 9)]]);
    expect(r.mag).toBe(5);
    expect(r.died).toEqual(r.xy);
    expect(r.caps).toEqual(r.xy);
  });

  test('W003 em alvo resistente: seis pellets, 54 de dano, uma carga', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      c.setCriticalEnabled(false);
      c.setPlayerPosition(100, 176);
      c.action('weapon-3'); c.step(1);
      const id = c.spawnEnemy(122, 176, { health: 200, frozen: true });
      const idx = h.getEvents().nextIndex;
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 300, y: 176 }, fire: true });
      c.step(1); c.setInput({ fire: false }); c.step(30);
      const hits = h.getEvents(idx).events.filter((e: any) => e.type === 'enemyDamaged' && e.enemyId === id);
      return { n: hits.length, total: hits.reduce((s: number, e: any) => s + e.amount, 0), mag: h.getState().weapons[2].magazine };
    });
    expect(r.n).toBe(6);
    expect(r.total).toBeCloseTo(54, 9);
    expect(r.mag).toBe(5);
  });

  test('12 E001 mortos a tiro geram 12 cápsulas únicas; coleta só na arma ativa com espaço', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      c.setCriticalEnabled(false);
      c.setPlayerInvulnerable(true);
      c.setPlayerPosition(50, 304);
      c.setWeaponAmmo(0, 12, 120);
      const idx = h.getEvents().nextIndex;
      const ids: number[] = [];
      for (let i = 0; i < 12; i++) {
        const id = c.spawnEnemy(100 + i * 25, 304, { frozen: true });
        if (id === null) return { error: `spawn ${i} recusado` };
        ids.push(id);
        const e = h.getState().enemies.find((q: any) => q.id === id);
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: e.x, y: e.y }, fire: true });
        c.step(1); c.setInput({ fire: false }); c.step(25);
        if (h.getState().weapons[0].magazine === 0) { c.setWeaponAmmo(0, 12, 120); }
      }
      const ev = h.getEvents(idx).events;
      const died = ev.filter((e: any) => e.type === 'enemyDied').map((e: any) => e.enemyId);
      const caps = ev.filter((e: any) => e.type === 'capsuleSpawned');
      const out: any = {
        died: died.length, uniqueDied: new Set(died).size,
        caps: caps.length, capEnemies: new Set(caps.map((e: any) => e.enemyId)).size,
        capIds: new Set(caps.map((e: any) => e.capsuleId)).size,
        onFloor: h.getState().capsules.length,
      };
      // Cápsula com a ativa (W001) de reserva cheia e W002 com espaço: fica no chão até trocar para W002.
      c.setWeaponAmmo(1, 6, 10);
      const cap = h.getState().capsules[0];
      const idx2 = h.getEvents().nextIndex;
      c.setPlayerPosition(cap.x - 10, cap.y);
      c.step(5);
      out.stillThere = h.getState().capsules.some((q: any) => q.id === cap.id);
      out.w1Reserve = h.getState().weapons[0].reserve;
      out.w1Mag = h.getState().weapons[0].magazine;
      c.action('weapon-2'); c.step(2);
      const got = h.getEvents(idx2).events.filter((e: any) => e.type === 'capsuleCollected');
      out.collected = got.map((e: any) => [e.capsuleId === cap.id, e.slot, e.reserve]);
      out.w2 = [h.getState().weapons[1].magazine, h.getState().weapons[1].reserve];
      return out;
    });
    expect(r.error).toBeUndefined();
    expect(r.died).toBe(12);
    expect(r.uniqueDied).toBe(12);
    expect(r.caps).toBe(12);
    expect(r.capEnemies).toBe(12);
    expect(r.capIds).toBe(12);
    expect(r.onFloor).toBe(12);
    expect(r.stillThere).toBe(true);
    expect(r.w1Reserve).toBe(120);
    expect(r.collected[0]).toEqual([true, 1, 11]);
    expect(r.w2).toEqual([6, 11]);
  });

  test('morte por mordida real de E001 na janela vulnerável do dash cancela o dash', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      // Encostada na borda oeste: dash para oeste não desloca, mas mantém a janela de 0,18 s (spec).
      const px = 32 + 9 + 0.02;
      c.setPlayerPosition(px, 176);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 200, y: 176 }, fire: false });
      c.setPlayerHealth(14); // mordida de 14 é letal
      c.spawnEnemy(px + 40, 176);
      let tele = -1;
      for (let i = 0; i < 600; i++) {
        c.step(1);
        const e = h.getState().enemies[0];
        if (e && e.state === 'TELEGRAPH') { tele = i; break; }
      }
      if (tele < 0) return { error: 'sem TELEGRAPH' };
      // TELEGRAPH dura 0,55 s = 33 passos. Começar o dash ~9 passos antes do ATTACK → ataque em dash+0,15 s.
      c.step(33 - 1 - 9);
      const idx = h.getEvents().nextIndex;
      c.setInput({ move: { x: -1, y: 0 } });
      c.action('dash');
      const trail: any[] = [];
      for (let i = 0; i < 20; i++) {
        const s = c.step(1);
        trail.push({ t: s.timeSeconds, dash: s.player.dashing, inv: s.player.dashInvulnerable, hp: s.player.health, phase: s.phase, st: s.enemies[0]?.state });
        if (s.phase === 'dead') break;
      }
      const ev = h.getEvents(idx).events;
      const start = ev.find((e: any) => e.type === 'dashStarted');
      const dmg = ev.find((e: any) => e.type === 'damageTaken');
      const died = ev.filter((e: any) => e.type === 'playerDied');
      const blocked = ev.filter((e: any) => e.type === 'damageBlocked').length;
      const s = h.getState();
      const startTick = start?.tick;
      return {
        started: !!start, dmgDtTicks: dmg && startTick !== undefined ? dmg.tick - startTick : null,
        dmgAmount: dmg?.amount, died: died.length, cause: died[0]?.cause, blocked,
        phase: s.phase, dashing: s.player.dashing, alive: s.player.alive, trail,
      };
    });
    expect(r.error).toBeUndefined();
    expect(r.started).toBe(true);
    expect(r.blocked).toBe(0);
    // Dano entre 0,12 s (7,2 passos) e 0,18 s (10,8 passos) após o início do dash.
    expect(r.dmgDtTicks).toBeGreaterThanOrEqual(8);
    expect(r.dmgDtTicks).toBeLessThanOrEqual(10);
    expect(r.dmgAmount).toBe(14);
    expect(r.died).toBe(1);
    expect(r.cause).toMatchObject({ enemyName: expect.any(String), amount: 14 });
    expect(r.phase).toBe('dead');
    expect(r.alive).toBe(false);
    expect(r.dashing).toBe(false);
    await expect(page.locator('[data-hud="death-screen"]')).toBeVisible();
  });

  test('mordida durante os 0,12 s iniciais do dash é bloqueada e não reaplica no mesmo ataque', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      const px = 32 + 9 + 0.02;
      c.setPlayerPosition(px, 176);
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 200, y: 176 }, fire: false });
      c.spawnEnemy(px + 40, 176);
      let tele = -1;
      for (let i = 0; i < 600; i++) { c.step(1); if (h.getState().enemies[0]?.state === 'TELEGRAPH') { tele = i; break; } }
      if (tele < 0) return { error: 'sem TELEGRAPH' };
      // Dash 2 passos antes do ATTACK: janela de 0,1 s do ataque começa dentro da invulnerabilidade.
      c.step(33 - 1 - 2);
      const idx = h.getEvents().nextIndex;
      c.setInput({ move: { x: -1, y: 0 } });
      c.action('dash');
      c.step(30);
      const ev = h.getEvents(idx).events;
      return {
        blocked: ev.filter((e: any) => e.type === 'damageBlocked').length,
        taken: ev.filter((e: any) => e.type === 'damageTaken').length,
        hp: h.getState().player.health,
      };
    });
    expect(r.error).toBeUndefined();
    expect(r.blocked).toBe(1);
    expect(r.taken).toBe(0);
    expect(r.hp).toBe(100);
  });
});

test.describe('T07 — regressão T05b com eventos de teclado sintéticos', () => {
  test('D segurado + Espaço descido e solto no mesmo quadro: 1 dashStarted, 0 dashRejected; repeat=true ignorado', async ({ page }) => {
    await setupGame(page, { manualStepping: false, disableWaves: true });
    const r = await page.evaluate(async () => {
      const h = (window as any).__ULTIMO_ANDAR__;
      const c = h.commands;
      c.setPlayerPosition(200, 176);
      c.setDashCharges(2);
      const target = window;
      const kd = (code: string, key: string, repeat = false) => target.dispatchEvent(new KeyboardEvent('keydown', { code, key, repeat, bubbles: true }));
      const ku = (code: string, key: string) => target.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
      const frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
      await frame();
      const idx = h.getEvents().nextIndex;
      // Tudo síncrono, dentro de um único quadro (o caso que o Phaser reentregava).
      kd('KeyD', 'd');
      kd('Space', ' ');
      ku('Space', ' ');
      for (let i = 0; i < 20; i++) await frame();
      // Repetições automáticas de Espaço não devem gerar novo dash.
      kd('Space', ' ', true);
      kd('Space', ' ', true);
      kd('Space', ' ', true);
      for (let i = 0; i < 10; i++) await frame();
      ku('KeyD', 'd');
      for (let i = 0; i < 5; i++) await frame();
      const ev = h.getEvents(idx).events;
      return {
        started: ev.filter((e: any) => e.type === 'dashStarted').length,
        rejected: ev.filter((e: any) => e.type === 'dashRejected').length,
        charges: h.getState().player.dashCharges,
      };
    });
    expect(r.started).toBe(1);
    expect(r.rejected).toBe(0);
  });
});

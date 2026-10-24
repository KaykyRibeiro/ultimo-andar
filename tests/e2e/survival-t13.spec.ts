/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { setupGame } from './helpers';

test.describe('T13 — sobrevivência pelo contrato público', () => {
  test.beforeEach(async ({ page }) => {
    await setupGame(page, { stage: 2, manualStepping: true, disableWaves: true });
  });

  test('início normal, seleção de vazio e coleta das duas armas parciais', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const initial = h.getState();
      c.action('weapon-2'); c.action('weapon-3'); c.action('weapon-next'); c.step();
      const empty = h.getState();
      c.interact(); c.step();
      const picked2 = h.getState();
      c.setPlayerPosition(240, 176); c.interact(); c.step();
      return { initial, empty, picked2, picked3: h.getState(), events: h.getEvents().events };
    });
    expect(r.initial.stage).toBe(2);
    expect(r.initial.slots.map(w => w && [w.instanceId, w.magazine, w.reserve])).toEqual([['start-w001', 12, 48], null, null]);
    expect(r.initial.groundWeapons.map(w => [w.instanceId, w.magazine, w.reserve])).toEqual([['arena-w002', 2, 5], ['arena-w003', 1, 4]]);
    expect(r.initial.crates).toHaveLength(3);
    expect(r.empty.player.activeWeaponSlot).toBe(0);
    expect(r.empty.weapons).toHaveLength(1);
    expect(r.events.filter(e => e.type === 'emptySlotSelected')).toHaveLength(2);
    expect(r.picked2.slots[1]).toMatchObject({ instanceId: 'arena-w002', magazine: 2, reserve: 5, active: true });
    expect(r.picked3.slots[2]).toMatchObject({ instanceId: 'arena-w003', magazine: 1, reserve: 4, active: true });
    expect(r.picked3.groundWeapons).toHaveLength(0);
  });

  test('quarta arma: 0,5 s completos, uma troca, IDs/munição/afixos preservados ao repegar', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setPlayerPosition(400, 176); c.setWeaponAmmo(0, 3, 7);
      const incoming = c.spawnWeapon(420, 176, { definitionId: 'W003', magazine: 1, reserve: 2, instanceId: 'quarta', affixes: [{ nome: 'opaco', valor: 7 }] });
      c.setInteractHeld(true); const opened = c.step();
      const before = c.step(29); const confirmed = c.step();
      c.step(120); const held = h.getState();
      c.setInteractHeld(false); c.step(); c.setInteractHeld(true); c.step(31);
      const repicked = h.getState();
      c.setInteractHeld(false); c.step(); c.setInteractHeld(true); c.step(31);
      return { incoming, opened, before, confirmed, held, repicked, again: h.getState(), events: h.getEvents().events };
    });
    expect(r.incoming).toBe('quarta');
    expect(r.opened.interaction.comparison).toMatchObject({ instanceId: 'quarta', slot: 0 });
    expect(r.before.slots[0]?.instanceId).toBe('lab-w001');
    expect(r.before.interaction.holdProgress).toBeLessThan(1);
    expect(r.confirmed.timeSeconds - r.opened.timeSeconds).toBeCloseTo(0.5, 8);
    expect(r.confirmed.slots[0]).toMatchObject({ instanceId: 'quarta', magazine: 1, reserve: 2, affixes: [{ nome: 'opaco', valor: 7 }] });
    expect(r.confirmed.groundWeapons.find(w => w.instanceId === 'lab-w001')).toMatchObject({ magazine: 3, reserve: 7, x: 420, y: 176 });
    expect(r.held.interaction.requiresRelease).toBe(true);
    expect(r.held.slots[0]?.instanceId).toBe('quarta');
    expect(r.repicked.slots[0]).toMatchObject({ instanceId: 'lab-w001', magazine: 3, reserve: 7 });
    expect(r.again.slots[0]).toMatchObject({ instanceId: 'quarta', magazine: 1, reserve: 2, affixes: [{ nome: 'opaco', valor: 7 }] });
    expect(r.events.filter(e => e.type === 'weaponReplaced')).toHaveLength(3);
    const ids = [...r.again.weapons, ...r.again.groundWeapons].map(w => w.instanceId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('soltar em 0,3 s zera hold e mantém painel; nova pressão conta do zero', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setInteractHeld(true); c.step(); const partial = c.step(18);
      c.setInteractHeld(false); const released = c.step(); c.step(90);
      c.setInteractHeld(true); c.step(); const before = c.step(29); const after = c.step();
      return { partial, released, before, after };
    });
    expect(r.partial.interaction.holdProgress).toBeCloseTo(0.6, 8);
    expect(r.released.interaction.holdProgress).toBe(0);
    expect(r.released.interaction.comparison).not.toBeNull();
    expect(r.before.slots[0]?.instanceId).toBe('lab-w001');
    expect(r.after.slots[0]?.instanceId).toBe('arena-w002');
  });

  test('comparação não pausa movimento, tiro, IA e idade; transferência usa munição viva', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false); c.setCriticalEnabled(false);
      c.setPlayerPosition(400, 176);
      c.spawnWeapon(420, 176, { definitionId: 'W002', magazine: 2, reserve: 5, instanceId: 'alvo' });
      c.spawnEnemy(500, 176); c.spawnCapsule(500, 280); c.interact(); c.step();
      const opened = h.getState();
      c.setInput({ move: { x: 0, y: 1 }, aim: { x: 580, y: 151 }, fire: true }); c.step(3);
      c.setInput({ move: { x: 0, y: 0 }, fire: false });
      const live = h.getState();
      c.spawnCapsule(live.player.x, live.player.y); c.step();
      c.setInteractHeld(true); c.step(31);
      return { opened, live, final: h.getState(), events: h.getEvents().events };
    });
    expect(r.live.phase).toBe('running');
    expect(r.live.tick).toBeGreaterThan(r.opened.tick);
    expect(r.live.player.y).toBeGreaterThan(r.opened.player.y);
    expect(r.live.interaction.comparison).not.toBeNull();
    expect(r.live.enemies[0]?.x).toBeLessThan(r.opened.enemies[0]!.x);
    expect(r.live.capsules[0]!.ageSeconds).toBeGreaterThan(r.opened.capsules[0]!.ageSeconds);
    expect(r.events.filter(e => e.type === 'shotFired')).toHaveLength(1);
    expect(r.final.groundWeapons.find(w => w.instanceId === 'lab-w001')).toMatchObject({ magazine: 11, reserve: 49 });
  });

  test('E durante dash é rejeitado sem fila até soltar e pressionar novamente', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setInput({ move: { x: -1, y: 0 }, fire: false }); c.action('dash');
      c.setInteractHeld(true); c.step(30); c.setInput({ move: { x: 0, y: 0 } });
      c.setPlayerPosition(112, 176); const held = c.step(60);
      c.setInteractHeld(false); c.step(); c.setInteractHeld(true); const fresh = c.step();
      return { held, fresh, events: h.getEvents().events };
    });
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'interactionRejected', reason: 'dash' }));
    expect(r.held.weapons).toHaveLength(1);
    expect(r.fresh.slots[1]?.instanceId).toBe('arena-w002');
  });

  test('E durante cura não interrompe Q e não coleta ao terminar', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerHealth(50); c.action('heal'); c.step(); c.setInteractHeld(true); const during = c.step();
      const after = c.step(60);
      c.setInteractHeld(false); c.step(); c.setInteractHeld(true); const fresh = c.step();
      return { during, after, fresh, events: h.getEvents().events };
    });
    expect(r.during.player.healing).toBe(true);
    expect(r.after.player).toMatchObject({ health: 85, flasks: 1 });
    expect(r.after.weapons).toHaveLength(1);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'interactionRejected', reason: 'heal' }));
    expect(r.fresh.slots[1]?.instanceId).toBe('arena-w002');
  });

  test('E durante recarga: painel preserva recarga; commit cancela sem transferir', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setWeaponAmmo(0, 3, 7); c.action('reload'); c.step(); c.interact(); const panel = c.step();
      c.setInteractHeld(true); c.step(31);
      return { panel, final: h.getState(), events: h.getEvents().events };
    });
    expect(r.panel.interaction.comparison).not.toBeNull();
    expect(r.panel.weapons[0]?.reload).toBe('reloading');
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'reloadCancelled', reason: 'weapon-transfer' }));
    expect(r.events.filter(e => e.type === 'reloadCompleted')).toHaveLength(0);
    expect(r.final.groundWeapons.find(w => w.instanceId === 'lab-w001')).toMatchObject({ magazine: 3, reserve: 7 });
  });

  test('caixa durante recarga não cancela; pickup com espaço livre cancela ao equipar', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setWeaponAmmo(0, 3, 7); c.action('reload'); c.step(); c.setPlayerPosition(80, 100); c.interact();
      const crate = c.step(); c.setPlayerPosition(112, 176); c.interact(); const picked = c.step();
      return { crate, picked, events: h.getEvents().events };
    });
    expect(r.crate.crates[0]?.opened).toBe(true);
    expect(r.crate.weapons[0]?.reload).toBe('reloading');
    expect(r.picked.weapons[0]).toMatchObject({ magazine: 3, reserve: 7, reload: 'none' });
    expect(r.events.filter(e => e.type === 'reloadCancelled')).toHaveLength(1);
  });

  test('cápsula com reserva cheia fica, mesmo carregador vazio; troca coleta só na ativa nova', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      c.setWeaponAmmo(0, 0, 120); c.spawnCapsule(112, 186); const full = c.step(30);
      c.action('weapon-2'); const switched = c.step();
      return { full, switched, events: h.getEvents().events };
    });
    expect(r.full.capsules).toHaveLength(1);
    expect(r.full.weapons[0]).toMatchObject({ magazine: 0, reserve: 120 });
    expect(r.switched.capsules).toHaveLength(0);
    expect(r.switched.weapons[1]).toMatchObject({ magazine: 6, reserve: 19 });
    expect(r.switched.weapons[0]).toMatchObject({ magazine: 0, reserve: 120 });
    expect(r.events.filter(e => e.type === 'capsuleCollected')).toHaveLength(1);
  });

  for (const kind of ['capsule', 'heart'] as const) {
    test(`expiração exata vence coleta de ${kind}`, async ({ page }) => {
      const r = await page.evaluate(kind => {
        const h = window.__ULTIMO_ANDAR__!, c = h.commands;
        c.setPlayerHealth(50);
        if (kind === 'capsule') c.spawnCapsule(500, 100); else c.spawnHeart(500, 100);
        const seconds = kind === 'capsule' ? 30 : 20;
        const before = c.step(seconds * 60 - 1);
        c.setPlayerPosition(500, 110); const after = c.step();
        return { before, after, events: h.getEvents().events };
      }, kind);
      expect(kind === 'capsule' ? r.before.capsules : r.before.hearts).toHaveLength(1);
      expect(kind === 'capsule' ? r.after.capsules : r.after.hearts).toHaveLength(0);
      expect(r.events.filter(e => e.type === `${kind}Expired`)).toHaveLength(1);
      expect(r.events.filter(e => e.type === `${kind}Collected`)).toHaveLength(0);
      expect(r.after.player.health).toBe(50);
      expect(r.after.weapons[0]?.reserve).toBe(48);
    });
  }

  test('pausa congela os dois pickups; retomar completa apenas o tempo ativo restante', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.spawnCapsule(500, 100); c.spawnHeart(500, 110); c.advanceTime(10);
      const before = h.getState(); c.pause(); c.advanceTime(40); const paused = h.getState();
      c.resume(); const at20 = c.advanceTime(10); const at30 = c.advanceTime(10);
      return { before, paused, at20, at30 };
    });
    expect(r.paused.tick).toBe(r.before.tick);
    expect(r.paused.capsules).toEqual(r.before.capsules);
    expect(r.paused.hearts).toEqual(r.before.hearts);
    expect(r.at20.capsules).toHaveLength(1);
    expect(r.at20.hearts).toHaveLength(0);
    expect(r.at30.capsules).toHaveLength(0);
  });

  test('LOOT após as 12 mortes congela expiração e permite interação', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.restart(707001, { stage: 2, loadout: 'normal' }); c.setPlayerInvulnerable(true);
      c.setNextHeartRolls(Array(12).fill(0.5));
      for (let i = 0; i < 3600 && h.getState().wave.phase !== 'loot'; i++) {
        c.step(); for (const e of h.getState().enemies) if (e.state !== 'SPAWN_WARNING') c.killEnemy(e.id);
      }
      const phase = h.getState().wave.phase;
      c.spawnCapsule(500, 100); c.spawnHeart(500, 110); c.setPlayerPosition(112, 176);
      const before = h.getState(); const after = c.advanceTime(40); c.interact(); const picked = c.step();
      return { phase, before, after, picked };
    });
    expect(r.phase).toBe('loot');
    expect(r.after.capsules).toEqual(r.before.capsules);
    expect(r.after.hearts).toEqual(r.before.hearts);
    expect(r.after.tick).toBeGreaterThan(r.before.tick);
    expect(r.picked.slots[1]?.instanceId).toBe('arena-w002');
  });

  test('caixa abre uma única vez, cria seis físicas e coleta só no passo seguinte', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(80, 100); c.setInteractHeld(true); const opened = c.step();
      const next = c.step(); c.step(60); c.setInteractHeld(false); c.step(); c.setInteractHeld(true); c.step();
      return { opened, next, final: h.getState(), events: h.getEvents().events };
    });
    expect(r.opened.capsules).toHaveLength(6);
    expect(r.opened.weapons[0]?.reserve).toBe(48);
    expect(r.opened.crates[0]?.opened).toBe(true);
    expect(r.opened.capsules.map(c => c.key)).toEqual([0, 1, 2, 3, 4, 5].map(i => `supply-01:${i}`));
    for (const c of r.opened.capsules) {
      expect(Math.hypot(c.x - 80, c.y - 80)).toBeCloseTo(24, 8);
      expect(c.collectableFromTick).toBe(r.opened.tick + 1);
    }
    expect(r.next.weapons[0]!.reserve).toBeGreaterThan(48);
    expect(r.events.filter(e => e.type === 'crateOpened')).toHaveLength(1);
    expect(r.events.filter(e => e.type === 'capsuleSpawned')).toHaveLength(6);
    expect(r.final.interaction.target?.id).not.toBe('supply-01');
  });

  test('coração fica com vida cheia, cura 10/5 uma vez e não recarrega frascos', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.spawnHeart(112, 186); const full = c.step(10);
      c.setPlayerHealth(50); const hurt = c.step(); c.setPlayerHealth(95); c.spawnHeart(112, 186); const capped = c.step();
      c.setPlayerHealth(92); c.action('heal'); c.step(); c.spawnHeart(112, 186); const healing = c.step(60);
      return { full, hurt, capped, healing, events: h.getEvents().events };
    });
    expect(r.full.hearts).toHaveLength(1);
    expect(r.hurt.player.health).toBe(60);
    expect(r.hurt.hearts).toHaveLength(0);
    expect(r.capped.player.health).toBe(100);
    expect(r.healing.player).toMatchObject({ health: 100, flasks: 2, healing: false });
    expect(r.events.filter(e => e.type === 'heartCollected').map(e => e.healed)).toEqual([10, 5, 8]);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'healInterrupted', reason: 'fullHealth' }));
  });

  test('limiar 4% de coração e deduplicação de morte não substituem cápsula', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setNextHeartRolls([0.0399, 0.04, 0.5]);
      const ids: number[] = [];
      for (let i = 0; i < 3; i++) {
        const id = c.spawnEnemy(500, 100 + i * 30, { frozen: true });
        if (id === null) throw new Error('fixture recusada');
        ids.push(id); c.killEnemy(id); c.killEnemy(id);
      }
      return { ids, state: h.getState(), events: h.getEvents().events };
    });
    expect(r.state.capsules).toHaveLength(3);
    expect(r.state.hearts).toHaveLength(1);
    expect(r.state.hearts[0]?.enemyId).toBe(r.ids[0]);
    expect(r.events.filter(e => e.type === 'heartSpawned')).toHaveLength(1);
  });

  test('100 mortes elegíveis em menos de 30 s: 100 cápsulas únicas, sem evicção', async ({ page }, info) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(560, 280); c.setNextHeartRolls(Array(100).fill(0.5));
      const rejected: number[] = [];
      for (let i = 0; i < 100; i++) {
        const id = c.spawnEnemy(250 + (i % 10) * 6, 150 + Math.floor(i / 10) * 12, { frozen: true });
        if (id === null) { rejected.push(i); continue; }
        c.killEnemy(id); c.killEnemy(id); if (i % 10 === 0) c.step();
      }
      return { rejected, state: h.getState(), events: h.getEvents().events };
    });
    expect(r.rejected).toEqual([]);
    expect(r.state.timeSeconds).toBeLessThan(30);
    expect(r.state.capsules).toHaveLength(100);
    for (const key of ['id', 'key', 'enemyId'] as const) expect(new Set(r.state.capsules.map(c => c[key])).size).toBe(100);
    expect(r.state.capsulePool).toEqual({ capacity: 128, live: 100 });
    expect(r.events.filter(e => e.type === 'capsuleSpawned')).toHaveLength(100);
    expect(r.events.filter(e => e.type === 'capsuleExpired')).toHaveLength(0);
    await info.attach('100-mortes-estado.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath('100-capsulas.png') });
  });

  test('mordida letal no mesmo passo de coração/cápsula/E impede toda coleta e troca', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(400, 176); c.setPlayerHealth(14); c.spawnEnemy(440, 176);
      for (let i = 0; i < 600 && h.getState().enemies[0]?.state !== 'TELEGRAPH'; i++) c.step();
      const telegraph = h.getState().enemies[0];
      if (telegraph?.state !== 'TELEGRAPH') throw new Error('sem telegráfico');
      // TELEGRAPH entra com progresso 0. Preparar pickups depois de 32 passos:
      // a próxima atualização completa os 33 passos (0,55 s) e aplica a mordida.
      c.step(32);
      c.spawnCapsule(h.getState().player.x, h.getState().player.y);
      c.spawnHeart(h.getState().player.x, h.getState().player.y);
      c.spawnWeapon(400, 186, { definitionId: 'W002', magazine: 1, reserve: 2 });
      const idx = h.getEvents().nextIndex; c.interact(); c.step();
      return { state: h.getState(), events: h.getEvents(idx).events };
    });
    expect(r.state.phase).toBe('dead');
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'damageTaken', amount: 14 }));
    expect(r.state.capsules).toHaveLength(1);
    expect(r.state.hearts).toHaveLength(1);
    expect(r.state.weapons).toHaveLength(1);
    expect(r.state.weapons[0]?.reserve).toBe(48);
    expect(r.events.filter(e => ['heartCollected', 'capsuleCollected', 'weaponPickedUp', 'weaponReplaced'].includes(e.type))).toEqual([]);
  });

  test('ciclos repetidos de troca/recarga não geram carga; tiro −1 e três caixas +18', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const total = () => [...h.getState().weapons, ...h.getState().groundWeapons].reduce((n, w) => n + w.magazine + w.reserve, h.getState().capsules.length);
      c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
      const initial = total();
      for (let i = 0; i < 8; i++) {
        c.setInteractHeld(true); c.step(31); c.setInteractHeld(false); c.step();
        c.action('reload'); c.advanceTime(2);
      }
      const cycles = total();
      c.setInput({ aim: { x: 300, y: 151 }, fire: true }); c.step(); c.setInput({ fire: false }); const shot = total();
      for (const pos of [[80, 100], [560, 156], [400, 252]]) {
        c.setPlayerPosition(pos[0]!, pos[1]!); c.interact(); c.step(); c.interact(); c.step();
      }
      return { initial, cycles, shot, final: total(), events: h.getEvents().events };
    });
    expect(r.cycles).toBe(r.initial);
    expect(r.shot).toBe(r.initial - 1);
    expect(r.final).toBe(r.shot + 18);
    expect(r.events.filter(e => e.type === 'crateOpened')).toHaveLength(3);
  });
});

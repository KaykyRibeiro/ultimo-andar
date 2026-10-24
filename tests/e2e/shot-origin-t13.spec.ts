/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setupGame } from './helpers';

const measured = JSON.parse(readFileSync('assets/etapa2/medidas-canos.json', 'utf8'));
const anchors: Array<{ slot: number; sector: number; x: number; y: number }> = [];
for (const [slot, key] of ['w001', 'w002', 'w003'].entries()) {
  for (let sector = 0; sector < 16; sector++) {
    const point = measured.byWeapon[key][sector].poses.disparo[0].muzzleFromFeet;
    anchors.push({ slot, sector, x: point.x, y: point.y });
  }
}

test.describe('T13 — D-019, ombro e cano medido da Etapa 2', () => {
  test.beforeEach(async ({ page }) => {
    await setupGame(page, { stage: 2, loadout: 'lab', manualStepping: true, disableWaves: true });
  });

  test('3 armas × 16 rumos: emissão no anchor de disparo/f00 e direção contínua até cursor', async ({ page }, info) => {
    const r = await page.evaluate(anchors => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const rows: unknown[] = [], errors: string[] = [];
      for (const a of anchors) {
        c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false); c.setCriticalEnabled(false);
        c.setPlayerPosition(300, 176); c.action((['weapon-1', 'weapon-2', 'weapon-3'] as const)[a.slot]!); c.step();
        const rad = a.sector * Math.PI / 8;
        const cursor = { x: 300 + 150 * Math.cos(rad), y: 151 + 150 * Math.sin(rad) };
        c.setInput({ move: { x: 0, y: 0 }, aim: cursor, fire: true });
        const idx = h.getEvents().nextIndex; c.step(); c.setInput({ fire: false });
        const shot = h.getEvents(idx).events.find(e => e.type === 'shotFired');
        if (!shot || shot.type !== 'shotFired') { errors.push(`slot${a.slot}/s${a.sector}: sem tiro`); continue; }
        const p = h.getState().player;
        const expected = { x: 300 + a.x, y: 176 + a.y };
        if (Math.hypot(shot.muzzle.x - expected.x, shot.muzzle.y - expected.y) > 1e-7) errors.push(`anchor slot${a.slot}/s${a.sector}`);
        if (p.aimSector !== a.sector) errors.push(`setor slot${a.slot}/s${a.sector}: ${p.aimSector}`);
        const aim = Math.atan2(cursor.y - expected.y, cursor.x - expected.x) * 180 / Math.PI;
        const diff = ((shot.angleDeg - aim + 540) % 360) - 180;
        if (Math.abs(diff) > 1e-7) errors.push(`ângulo slot${a.slot}/s${a.sector}: ${diff}`);
        if (p.aimReference.x !== 300 || p.aimReference.y !== 151) errors.push('ombro incorreto');
        if (h.getState().weapons[a.slot]!.magazine !== (a.slot === 0 ? 11 : 5)) errors.push('custo diferente de uma carga');
        rows.push({ slot: a.slot, sector: a.sector, expected, actual: shot.muzzle, aim: shot.angleDeg, projectiles: shot.projectiles });
      }
      return { rows, errors };
    }, anchors);
    expect(r.rows).toHaveLength(48);
    expect(r.errors).toEqual([]);
    await info.attach('48-origens-medidas.json', { body: JSON.stringify(r, null, 2), contentType: 'application/json' });
  });

  test('raio morto no ombro, cursor curto/zero/atrás e histerese preservam frente', async ({ page }) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      c.setPlayerPosition(300, 176); c.setInput({ move: { x: 0, y: 0 }, aim: { x: 500, y: 151 }, fire: false }); c.step();
      const results: Array<{ distance: number; angle: number; sector: number; shotAngle: number | null }> = [];
      for (const distance of [0, 5, 8, 9]) {
        c.step(60); c.setInput({ aim: { x: 300 + distance, y: 151 }, fire: true });
        const idx = h.getEvents().nextIndex; c.step(); c.setInput({ fire: false });
        const shot = h.getEvents(idx).events.find(e => e.type === 'shotFired');
        const p = h.getState().player;
        results.push({ distance, angle: p.aimAngleDeg, sector: p.aimSector, shotAngle: shot?.type === 'shotFired' ? shot.angleDeg : null });
      }
      const sectors: number[] = [];
      for (const angle of [13.25, 13.3, 9.25, 9.2]) {
        const t = angle * Math.PI / 180;
        c.setInput({ aim: { x: 300 + 150 * Math.cos(t), y: 151 + 150 * Math.sin(t) } }); c.step();
        sectors.push(h.getState().player.aimSector);
      }
      return { results, sectors };
    });
    for (const row of r.results) {
      expect(row.sector).toBe(0); expect(row.angle).toBeCloseTo(0, 8); expect(row.shotAngle).toBeCloseTo(0, 8);
    }
    expect(r.sectors).toEqual([0, 1, 1, 0]);
  });

  test('cobertura: 3 armas × 16 rumos × 3 faces sem nascer ou cruzar parede', async ({ page }, info) => {
    const r = await page.evaluate(() => {
      const h = window.__ULTIMO_ANDAR__!, c = h.commands;
      const errors: string[] = []; let fired = 0, blocked = 0, cases = 0;
      const rect = { x: 320, y: 64, w: 32, h: 64 };
      const inside = (x: number, y: number) => x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h;
      for (const pos of [[310.98, 96], [361.02, 96], [336, 137.02]]) for (let slot = 0; slot < 3; slot++) for (let sector = 0; sector < 16; sector++) {
        cases++;
        c.restart(707001, { stage: 2, loadout: 'lab' }); c.setWavesEnabled(false);
        if (!c.setPlayerPosition(pos[0]!, pos[1]!)) { errors.push('posição inválida'); continue; }
        c.action((['weapon-1', 'weapon-2', 'weapon-3'] as const)[slot]!); c.step();
        const theta = sector * Math.PI / 8;
        c.setInput({ move: { x: 0, y: 0 }, aim: { x: pos[0]! + 150 * Math.cos(theta), y: pos[1]! - 25 + 150 * Math.sin(theta) }, fire: true });
        const idx = h.getEvents().nextIndex; c.step(); c.setInput({ fire: false });
        const ev = h.getEvents(idx).events;
        const shots = ev.filter(e => e.type === 'shotFired'); const blocks = ev.filter(e => e.type === 'shotBlockedByWall');
        fired += shots.length; blocked += blocks.length;
        if (shots.length + blocks.length !== 1) errors.push(`p${pos}/slot${slot}/s${sector}: emissão ambígua`);
        const mag = h.getState().weapons[slot]!.magazine;
        if (mag !== (slot === 0 ? 12 : 6) - shots.length) errors.push('débito sem emissão');
        for (const shot of shots) {
          if (inside(shot.muzzle.x, shot.muzzle.y)) errors.push('cano dentro da parede');
          if (pos[0]! < 320 && shot.muzzle.x > 352 && shot.muzzle.y >= 64 && shot.muzzle.y <= 128) errors.push('cano do outro lado');
        }
        const previous = new Map<number, { x: number; y: number }>();
        for (let tick = 0; tick < 45; tick++) {
          for (const p of h.getState().projectiles) {
            if (inside(p.x, p.y)) errors.push(`projétil na parede ${cases}`);
            const before = previous.get(p.id);
            if (before && ((before.x <= 320 && p.x >= 352) || (before.x >= 352 && p.x <= 320)) && before.y >= 64 && before.y <= 128 && p.y >= 64 && p.y <= 128) errors.push('atravessou parede');
            previous.set(p.id, { x: p.x, y: p.y });
          }
          c.step();
        }
      }
      return { cases, fired, blocked, errors };
    });
    expect(r.cases).toBe(144);
    expect(r.fired + r.blocked).toBe(144);
    expect(r.blocked).toBeGreaterThan(0);
    expect(r.errors).toEqual([]);
    await info.attach('cobertura-d019.json', { body: JSON.stringify(r), contentType: 'application/json' });
  });
});

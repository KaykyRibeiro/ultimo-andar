/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test';
import type { FlowState } from '../../src/shared/contract';

export async function bootCycle(page: Page, options: { start?: boolean; seed?: number; clock?: boolean } = {}) {
  if (options.clock) await page.clock.install();
  await page.goto('/?stage=3&autopause=0');
  await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__ && !!(window as any).__ULTIMO_ANDAR_PERSIST__ && !!document.querySelector('canvas'));
  await expect(page.locator('[data-hud="menu"]')).toBeVisible();
  if (options.start !== false) {
    await page.evaluate(seed => {
      const c = window.__ULTIMO_ANDAR__!.commands;
      c.setManualStepping(true); c.newRun(seed); c.resume();
      c.setInput({ move: { x: 0, y: 0 }, aim: { x: 500, y: 100 }, fire: false });
    }, options.seed ?? 707001);
    await expect(page.locator('[data-hud="cabin"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__ULTIMO_ANDAR__!.getState().run?.visit?.hintShown)).toBe(true);
  }
  if (options.clock) await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
}

export async function state(page: Page) {
  return page.evaluate(() => window.__ULTIMO_ANDAR__!.getState());
}

export async function go(page: Page, flow: FlowState, waves = false) {
  return page.evaluate(({ flow, waves }) => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands;
    c.goToState(flow); c.setWavesEnabled(waves); c.setPlayerInvulnerable(true); c.resume();
    return h.getState();
  }, { flow, waves });
}

export async function render(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export async function readyClick(page: Page, hud: string) {
  const b = page.locator(`[data-hud="${hud}"]`);
  await expect(b).toBeVisible(); await expect(b).not.toHaveAttribute('aria-disabled', 'true'); await b.click();
}

export async function cabinTab(page: Page, tab: 'prepare' | 'buy' | 'sell') {
  await page.locator(`[data-hud="cabin-tab"][data-tab="${tab}"]:visible`).click();
}

export async function save(page: Page) {
  expect(await page.evaluate(() => (window as any).__ULTIMO_ANDAR_PERSIST__.saveNow())).toBe(true);
}

export async function continueSaved(page: Page, resume = true) {
  await page.reload();
  const b = page.locator('[data-hud="menu-item"][data-action="continue"]');
  await expect(b).toBeVisible();
  await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setManualStepping(true));
  await b.click();
  await expect(page.locator('[data-hud="confirm-dialog"][data-kind="restored"]')).toBeVisible();
  if (resume) {
    await readyClick(page, 'restored-continue');
    const f = (await state(page)).run?.flowState;
    if (f === 'EXPLORACAO' || f === 'BOSS') await readyClick(page, 'countdown-resume');
  }
}

export async function worldKey(page: Page, key = 'KeyE') {
  // Entrada real precisa ser devolvida ao dispositivo; setInput injeta também
  // a fonte de ações e, enquanto ativo, ignora o teclado físico deliberadamente.
  await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.setInput(null));
  await page.keyboard.press(key); await render(page);
  await page.evaluate(() => window.__ULTIMO_ANDAR__!.commands.step());
}

export async function clearEncounter(page: Page) {
  return page.evaluate(() => {
    const h = window.__ULTIMO_ANDAR__!, c = h.commands;
    for (let i = 0; i < 1800; i++) {
      c.step();
      for (const e of h.getState().enemies) if (e.state !== 'SPAWN_WARNING' && e.state !== 'DEAD') c.killEnemy(e.id);
      const s = h.getState(), room = s.run?.rooms.find(r => r.roomId === s.run?.activeRoomId);
      if (room?.encounter.phase === 'cleared') return s;
    }
    throw new Error('encontro não terminou em 1800 passos');
  });
}

/** Assinatura independente de fixture corrompida/incompatível, sem importar o validador do produto. */
export function signEnvelope(value: Record<string, any>) {
  const copy = structuredClone(value); delete copy.checksum;
  const canonical = (v: any): string => Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v);
  let hash = 2166136261;
  for (const byte of Buffer.from(canonical(copy), 'utf8')) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
  return { ...copy, checksum: hash.toString(16).padStart(8, '0') };
}

import type { Page } from '@playwright/test';
import type { GameEvent, GameEventType, GameSnapshot, HudSnapshot, QaAction, QaEventPage, QaInput, UltimoAndarQaHook } from '../../src/shared/contract';

declare const window: {
  __ULTIMO_ANDAR__?: UltimoAndarQaHook;
};

export async function setupGame(page: Page, options: { manualStepping?: boolean; disableWaves?: boolean; stage?: 1 | 2; loadout?: 'normal' | 'lab' } = {}) {
  await page.goto('/?autopause=0');
  await page.waitForFunction(() => !!window.__ULTIMO_ANDAR__);
  // O gancho é instalado antes de a cena Phaser terminar o create(); só depois de passos em tempo real os
  // ouvintes de teclado existem. Sem esta espera, teclas reais se perdiam sob carga paralela (T07).
  await page.waitForFunction(() => window.__ULTIMO_ANDAR__!.getState().tick > 2 && !!(globalThis as any).document.querySelector('canvas'));

  // As specs herdadas verificam a mira nos pés e três armas da Etapa 1.
  // Etapa 2 precisa ser pedida explicitamente, com seu início normal por padrão.
  await page.evaluate(({ stage, loadout }) => {
    window.__ULTIMO_ANDAR__!.commands.restart(707001, { stage, loadout });
  }, { stage: options.stage ?? 1, loadout: options.loadout ?? (options.stage === 2 ? 'normal' : 'lab') });

  if (options.manualStepping) {
    await page.evaluate(() => {
      window.__ULTIMO_ANDAR__!.commands.setManualStepping(true);
    });
  }

  if (options.disableWaves) {
    await page.evaluate(() => {
      window.__ULTIMO_ANDAR__!.commands.setWavesEnabled(false);
      window.__ULTIMO_ANDAR__!.commands.clearEnemies();
    });
  }
}

export async function getQaHook(page: Page): Promise<UltimoAndarQaHook> {
  return page.evaluate(() => window.__ULTIMO_ANDAR__!);
}

export async function getState(page: Page): Promise<GameSnapshot> {
  return page.evaluate(() => window.__ULTIMO_ANDAR__!.getState());
}

export async function getHudState(page: Page): Promise<HudSnapshot> {
  return page.evaluate(() => window.__ULTIMO_ANDAR__!.getHudState());
}

export async function step(page: Page, count = 1): Promise<GameSnapshot> {
  return page.evaluate((c) => window.__ULTIMO_ANDAR__!.commands.step(c), count);
}

export async function waitForDashComplete(page: Page, maxSteps = 30): Promise<GameSnapshot> {
  return page.evaluate((max) => {
    const hook = window.__ULTIMO_ANDAR__!;
    for (let i = 0; i < max && hook.getState().player.dashing; i++) {
      hook.commands.step(1);
    }
    return hook.getState();
  }, maxSteps);
}

export async function getEvents(page: Page, sinceIndex = 0): Promise<QaEventPage> {
  return page.evaluate((idx) => window.__ULTIMO_ANDAR__!.getEvents(idx), sinceIndex);
}

export async function getEventsOfType<T extends GameEventType>(page: Page, type: T, sinceIndex = 0): Promise<Array<Extract<GameEvent, { type: T }>>> {
  const pageResult = await getEvents(page, sinceIndex);
  return pageResult.events.filter((e: any): e is Extract<GameEvent, { type: T }> & { index: number } => e.type === type);
}

export async function action(page: Page, name: QaAction): Promise<void> {
  await page.evaluate((a) => window.__ULTIMO_ANDAR__!.commands.action(a), name);
}

export async function setInput(page: Page, input: Partial<QaInput> | null): Promise<void> {
  await page.evaluate((inp) => window.__ULTIMO_ANDAR__!.commands.setInput(inp), input);
}

export async function setPlayerPosition(page: Page, x: number, y: number): Promise<boolean> {
  return page.evaluate(({ px, py }) => window.__ULTIMO_ANDAR__!.commands.setPlayerPosition(px, py), { px: x, py: y });
}

export async function setAim(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(({ ax, ay }) => window.__ULTIMO_ANDAR__!.commands.setAim(ax, ay), { ax: x, ay: y });
}

export async function setWeaponAmmo(page: Page, slot: number, mag: number, reserve: number): Promise<void> {
  await page.evaluate(({ s, m, r }) => window.__ULTIMO_ANDAR__!.commands.setWeaponAmmo(s, m, r), { s: slot, m: mag, r: reserve });
}

export async function setDashCharges(page: Page, charges: number): Promise<void> {
  await page.evaluate((c) => window.__ULTIMO_ANDAR__!.commands.setDashCharges(c), charges);
}

export async function setPlayerHealth(page: Page, health: number): Promise<void> {
  await page.evaluate((h) => window.__ULTIMO_ANDAR__!.commands.setPlayerHealth(h), health);
}

export async function setFlasks(page: Page, flasks: number): Promise<void> {
  await page.evaluate((f) => window.__ULTIMO_ANDAR__!.commands.setFlasks(f), flasks);
}

export async function setPlayerInvulnerable(page: Page, inv: boolean): Promise<void> {
  await page.evaluate((i) => window.__ULTIMO_ANDAR__!.commands.setPlayerInvulnerable(i), inv);
}

export async function setCriticalEnabled(page: Page, crit: boolean): Promise<void> {
  await page.evaluate((c) => window.__ULTIMO_ANDAR__!.commands.setCriticalEnabled(c), crit);
}

export async function spawnEnemy(page: Page, x: number, y: number, options?: { health?: number; frozen?: boolean }): Promise<number | null> {
  return page.evaluate(({ ex, ey, opt }) => window.__ULTIMO_ANDAR__!.commands.spawnEnemy(ex, ey, opt), { ex: x, ey: y, opt: options });
}

export async function killEnemy(page: Page, id: number): Promise<boolean> {
  return page.evaluate((eid) => window.__ULTIMO_ANDAR__!.commands.killEnemy(eid), id);
}

export async function spawnCapsule(page: Page, x: number, y: number): Promise<number | null> {
  return page.evaluate(({ cx, cy }) => window.__ULTIMO_ANDAR__!.commands.spawnCapsule(cx, cy), { cx: x, cy: y });
}

export async function restartGame(page: Page, seed?: number): Promise<GameSnapshot> {
  return page.evaluate((s) => window.__ULTIMO_ANDAR__!.commands.restart(s), seed);
}

import { test, expect } from '@playwright/test';
import { action, getEvents, getEventsOfType, getState, setInput, setPlayerHealth, setPlayerPosition, setupGame, step } from './helpers';

test.describe('Morte do jogador: durante dash e ciclo de vida', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: true, disableWaves: true });
    await setPlayerPosition(page, 300, 176);
  });

  test('morte durante a janela vulnerável do dash interrompe o deslocamento e emite playerDied', async ({ page }) => {
    // Inicia dash em direção a Leste
    await setInput(page, { move: { x: 1, y: 0 }, fire: false });
    await action(page, 'dash');
    await step(page, 1);

    // Avança até a janela vulnerável do dash (após os primeiros 0.12s de invulnerabilidade)
    let state = await getState(page);
    while (state.player.dashing && state.player.dashInvulnerable) {
      state = await step(page, 1);
    }

    expect(state.player.dashing).toBe(true);
    expect(state.player.dashInvulnerable).toBe(false);

    // Aplica dano fatal reduzindo a vida a 0
    const eventIdx = (await getEvents(page)).nextIndex;
    await setPlayerHealth(page, 0);
    await step(page, 1);

    state = await getState(page);
    expect(state.phase).toBe('dead');
    expect(state.player.alive).toBe(false);
    expect(state.player.health).toBe(0);
    expect(state.player.dashing).toBe(false); // Dash interrompido atomicamente

    const deathEvents = await getEventsOfType(page, 'playerDied', eventIdx);
    expect(deathEvents).toHaveLength(1);

    // Tela de morte exibida no HUD DOM
    const deathScreen = page.locator('[data-hud="death-screen"]');
    await expect(deathScreen).toBeVisible();
    await expect(deathScreen).not.toHaveClass(/hidden/);
  });

  test('ações de combate e movimentação são bloqueadas após a morte', async ({ page }) => {
    // Reduz vida a zero para entrar no estado de morte
    await setPlayerHealth(page, 0);
    await step(page, 1);

    let state = await getState(page);
    expect(state.player.alive).toBe(false);

    const eventIdx = (await getEvents(page)).nextIndex;

    // Tentativa de Dash
    await action(page, 'dash');
    await step(page, 1);
    const dashStarted = await getEventsOfType(page, 'dashStarted', eventIdx);
    expect(dashStarted).toHaveLength(0);

    // Tentativa de Recarga
    await action(page, 'reload');
    await step(page, 1);
    const reloadStarted = await getEventsOfType(page, 'reloadStarted', eventIdx);
    expect(reloadStarted).toHaveLength(0);

    // Tentativa de Disparo
    await setInput(page, { fire: true });
    await step(page, 1);
    const shotFired = await getEventsOfType(page, 'shotFired', eventIdx);
    expect(shotFired).toHaveLength(0);

    // Tentativa de Cura
    await action(page, 'heal');
    await step(page, 1);
    const healStarted = await getEventsOfType(page, 'healStarted', eventIdx);
    expect(healStarted).toHaveLength(0);
  });

  test('botão "Tentar novamente" na tela de morte reinicia a simulação e recupera P07', async ({ page }) => {
    // Provoca morte
    await setPlayerHealth(page, 0);
    await step(page, 1);

    const deathScreen = page.locator('[data-hud="death-screen"]');
    await expect(deathScreen).toBeVisible();

    const retryButton = page.locator('[data-hud="death-retry"]');
    await expect(retryButton).toBeVisible();

    // Clica no botão de tentar novamente
    const eventIdx = (await getEvents(page)).nextIndex;
    await retryButton.click();

    // Processa reinício
    await step(page, 1);

    const restartEvents = await getEventsOfType(page, 'restarted', eventIdx);
    expect(restartEvents).toHaveLength(1);

    const state = await getState(page);
    expect(state.phase).toBe('running');
    expect(state.player.alive).toBe(true);
    expect(state.player.health).toBe(100);

    // Tela de morte fica oculta
    await expect(deathScreen).toHaveClass(/hidden/);
  });
});

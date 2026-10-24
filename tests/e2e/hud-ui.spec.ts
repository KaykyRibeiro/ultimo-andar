import { test, expect } from '@playwright/test';
import { action, getHudState, getState, setDashCharges, setFlasks, setPlayerHealth, setPlayerPosition, setupGame, setWeaponAmmo, step } from './helpers';

test.describe('HUD DOM e Menus: integridade de exibição e controles', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await setupGame(page, { manualStepping: false, disableWaves: true });
    await setPlayerPosition(page, 300, 176);
  });

  test('HUD reflete vida e frascos em tempo real', async ({ page }) => {
    const healthText = page.locator('[data-hud="health"]');
    const healthBar = page.locator('[data-hud="health-bar"]');
    const flasksBox = page.locator('[data-hud="flasks"]');

    // Estado inicial: 100 de vida, 2 frascos
    await expect(healthText).toHaveText('100/100');
    await expect(healthText).toHaveAttribute('data-value', '100');

    // Altera vida para 65
    await setPlayerHealth(page, 65);
    await expect(healthText).toHaveText('65/100');
    await expect(healthText).toHaveAttribute('data-value', '65');

    // Altera frascos para 1
    await setFlasks(page, 1);
    await expect(flasksBox).toContainText('1');
  });

  test('HUD reflete troca de armas e munições em tempo real', async ({ page }) => {
    const card1 = page.locator('[data-hud="weapon-1"]');
    const card2 = page.locator('[data-hud="weapon-2"]');
    const card3 = page.locator('[data-hud="weapon-3"]');

    // Arma 1 ativa inicialmente
    await expect(card1).toHaveClass(/active/);
    await expect(card2).not.toHaveClass(/active/);
    await expect(card3).not.toHaveClass(/active/);

    // Ajusta munição de W001 para 8/40
    await setWeaponAmmo(page, 0, 8, 40);
    await expect(card1.locator('.card-mag')).toHaveText('8');
    await expect(card1.locator('.card-res')).toHaveText('40');

    // Troca para arma 2 via tecla '2'
    await page.keyboard.press('Digit2');
    await expect(card2).toHaveClass(/active/);
    await expect(card1).not.toHaveClass(/active/);

    // Troca para arma 3 via tecla '3'
    await page.keyboard.press('Digit3');
    await expect(card3).toHaveClass(/active/);
    await expect(card2).not.toHaveClass(/active/);
  });

  test('menu de pausa abre com Esc, navega por controles, configurações e retoma', async ({ page }) => {
    test.setTimeout(60000);
    const pauseMenu = page.locator('[data-hud="pause-menu"]');
    await expect(pauseMenu).toHaveClass(/hidden/);

    // Pressiona Esc para abrir pausa
    await page.keyboard.press('Escape');
    await expect(pauseMenu).not.toHaveClass(/hidden/);
    await expect(pauseMenu).toBeVisible();

    // Abre tela de Controles
    await page.locator('[data-hud="pause-controls"]').click();
    await expect(page.locator('[data-hud="controls-list"]')).toBeVisible();

    // Volta para o menu raiz de pausa
    await page.locator('[data-hud="controls-back"]').click();
    await expect(page.locator('[data-hud="pause-controls"]')).toBeVisible();

    // Abre tela de Configurações
    await page.locator('[data-hud="pause-settings"]').click();
    await expect(page.locator('[data-hud="setting-volume"]')).toBeVisible();
    await expect(page.locator('[data-hud="setting-reduceShake"]')).toBeVisible();
    await expect(page.locator('[data-hud="setting-reduceFlashes"]')).toBeVisible();

    // Altera toggle de tremor
    const shakeToggle = page.locator('[data-hud="setting-reduceShake"]');
    await shakeToggle.click();
    await expect(shakeToggle).toHaveAttribute('aria-checked', 'true');

    // Volta para o menu raiz de pausa
    await page.locator('[data-hud="settings-back"]').click();

    // Clica em Continuar para retomar o jogo
    await page.locator('[data-hud="pause-resume"]').click();
    await expect(pauseMenu).toHaveClass(/hidden/);

    // Estado do jogo deve estar em execução
    const state = await getState(page);
    expect(state.phase).toBe('running');
  });

  test('menu de confirmação de reinício recria a arena', async ({ page }) => {
    // Altera vida e munição
    await setPlayerHealth(page, 45);
    await setWeaponAmmo(page, 0, 2, 5);

    // Abre pausa
    await page.keyboard.press('Escape');
    const pauseMenu = page.locator('[data-hud="pause-menu"]');
    await expect(pauseMenu).toBeVisible();

    // Clica em 'Reiniciar arena' para abrir confirmação
    await page.locator('[data-hud="pause-restart"]').click();
    await expect(page.locator('[data-hud="confirm-restart"]')).toBeVisible();

    // Clica em confirmar reinício
    await page.locator('[data-hud="confirm-restart"]').click();

    // Menu fecha e jogo reinicia para valores padrão
    await expect(pauseMenu).toHaveClass(/hidden/);
    const state = await getState(page);
    expect(state.phase).toBe('running');
    expect(state.player.health).toBe(100);
    expect(state.weapons[0].magazine).toBe(12);
  });
});

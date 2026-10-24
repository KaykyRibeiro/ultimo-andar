import { test, expect } from '@playwright/test';
import { getEvents, getEventsOfType, getState, setDashCharges, setPlayerPosition, setupGame } from './helpers';

test.describe('Regressão T05b: segurar tecla de movimento + Espaço gera apenas 1 dash e zero dashRejected', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    // Aqui usamos o loop em tempo real do jogo com entrada real do teclado
    await setupGame(page, { manualStepping: false, disableWaves: true });
    await setPlayerPosition(page, 300, 176);
    await setDashCharges(page, 2);
  });

  test('segurar KeyD e pressionar Space gera exatamente 1 dashStarted e zero dashRejected', async ({ page }) => {
    // Garante que o canvas/jogo está com foco
    await page.locator('canvas').click();

    const eventIdx = (await getEvents(page)).nextIndex;

    // Segura a tecla D (mover para a direita)
    await page.keyboard.down('KeyD');
    // Pressiona Espaço (dash enquanto se move)
    await page.keyboard.press('Space');
    // Aguarda 100ms enquanto continua segurando D
    await page.waitForTimeout(100);
    // Solta D
    await page.keyboard.up('KeyD');

    // Aguarda o fim do dash
    await page.waitForTimeout(250);

    const started = await getEventsOfType(page, 'dashStarted', eventIdx);
    const rejected = await getEventsOfType(page, 'dashRejected', eventIdx);

    // O bug corrigido na T05b gerava dashStarted + dashRejected no mesmo tick por duplicação do keydown
    expect(started, 'Exatamente um dash deve ser iniciado').toHaveLength(1);
    expect(rejected, 'Nenhum dashRejected deve ser emitido pelo aperto do Espaço').toHaveLength(0);
    // Consumiu exatamente uma carga no momento do disparo
    expect(started[0].chargesLeft).toBe(1);
  });

  test('testa todas as direções seguradas (W, A, S, W+D): sem dash duplicado ou rejeitado espúrio', async ({ page }) => {
    await page.locator('canvas').click();

    const scenarios = [
      { name: 'Norte (KeyW)', keys: ['KeyW'] },
      { name: 'Oeste (KeyA)', keys: ['KeyA'] },
      { name: 'Sul (KeyS)', keys: ['KeyS'] },
      { name: 'Diagonal Nordeste (KeyW + KeyD)', keys: ['KeyW', 'KeyD'] },
    ];

    for (const sc of scenarios) {
      await setPlayerPosition(page, 300, 176);
      await setDashCharges(page, 2);

      const eventIdx = (await getEvents(page)).nextIndex;

      for (const k of sc.keys) await page.keyboard.down(k);
      await page.keyboard.press('Space');
      await page.waitForTimeout(50);
      for (const k of sc.keys) await page.keyboard.up(k);

      await page.waitForTimeout(250);

      const started = await getEventsOfType(page, 'dashStarted', eventIdx);
      const rejected = await getEventsOfType(page, 'dashRejected', eventIdx);

      expect(started, `Cenário ${sc.name}: 1 dashStarted`).toHaveLength(1);
      expect(rejected, `Cenário ${sc.name}: 0 dashRejected`).toHaveLength(0);
    }
  });

  test('segurar Space continuo não consome a segunda carga por auto-repeat', async ({ page }) => {
    await page.locator('canvas').click();
    await setPlayerPosition(page, 300, 176);
    await setDashCharges(page, 2);

    const eventIdx = (await getEvents(page)).nextIndex;

    // Pressiona e mantém Space por 400ms (tempo suficiente para o SO disparar auto-repeat de keydown)
    await page.keyboard.down('Space');
    await page.waitForTimeout(400);
    await page.keyboard.up('Space');

    const started = await getEventsOfType(page, 'dashStarted', eventIdx);
    // Deve ter consumido apenas 1 dash, pois repetições são filtradas
    expect(started).toHaveLength(1);
    expect(started[0].chargesLeft).toBe(1);
  });
});

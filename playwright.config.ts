import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Fixo em 4: testes de HUD medem janelas visuais em tempo de parede; com o padrão
  // (metade dos núcleos, 8 nesta máquina) a disputa de CPU faz 1–2 falharem de forma intermitente.
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'qa/playwright-report' }]],
  outputDir: 'qa/test-results',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

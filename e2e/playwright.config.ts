import { defineConfig } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3001';

export default defineConfig({
  testDir: './tests',
  // Orden determinista: un solo worker y archivos numerados (los que destruyen sesiones van al final).
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  globalSetup: './support/global-setup.ts',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  // No hay webServer propio: se usan los servicios ya en marcha (global-setup falla con un mensaje claro si no responden).
  use: {
    baseURL,
    channel: 'chrome', // Chrome instalado en el equipo; no se descargan navegadores.
    locale: 'es-PE',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
});

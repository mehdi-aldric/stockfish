import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout sur l'app construite (npm run build d'abord).
 * Les appels à Lichess / Chess.com sont simulés, sauf dans e2e/live.spec.ts
 * (lancé seulement avec LIVE=1).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    ...devices['iPhone 13'],
    browserName: 'chromium',
    baseURL: 'http://localhost:4174',
    trace: 'off',
    serviceWorkers: 'block',
    // Pas d'animation d'ouverture pendant les tests.
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'npx vite preview --port 4174 --strictPort --bypass-lock',
    url: 'http://localhost:4174',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});

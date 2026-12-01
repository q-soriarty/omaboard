import { defineConfig, devices } from '@playwright/test';

// The smoke tests load the built extension's pages as plain pages from a static server; extension.spec.ts
// loads the unpacked build into headless Chromium itself.
// Build first: `npm run build` (the `e2e` recipe of the justfile does).
// `E2E_PORT` picks the preview port (default 4173). Each run serves its own build on its own port and never
// attaches to a server that is already there, so parallel checkouts cannot test each other's build.
const port = Number(process.env['E2E_PORT'] ?? 4173);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/e2e',
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['junit', { outputFile: 'test-results/e2e-junit.xml' }]],
  use: {
    baseURL: origin,
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run preview --workspace @omaboard/host-extension -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: `${origin}/board.html`,
    reuseExistingServer: false,
  },
});

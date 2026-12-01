import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './test/browser',
  timeout: 240000,
  fullyParallel: false,
  use: {
    baseURL: 'http://127.0.0.1:4318',
    browserName: 'chromium',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 1100 },
  },
  reporter: 'list',
  webServer: {
    command: `PORT=4318 RELAY_DB=data/browser-${Date.now()}.sqlite npm start`,
    url: 'http://127.0.0.1:4318',
    reuseExistingServer: false,
    timeout: 30000,
  },
});

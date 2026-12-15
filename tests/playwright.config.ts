import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:18936';

export default defineConfig({
  testDir: '.',
  workers: 1,
  forbidOnly: true,
  use: { baseURL, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    { name: 'contract', testMatch: 'contract/**/*.spec.ts' },
    { name: 'browser', testMatch: 'e2e/**/*.spec.ts', use: { channel: 'chrome' } },
  ],
  webServer: {
    command: 'sh scripts/serve-cross-app-fixture.sh',
    cwd: resolve(__dirname, '..'),
    url: baseURL + '/up',
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
  },
});

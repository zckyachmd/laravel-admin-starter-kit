import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const port = process.env.CROSS_APP_PORT ?? '18936';
if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error('CROSS_APP_PORT must be a loopback port from 1024 through 65535.');
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  workers: 1,
  forbidOnly: true,
  use: { baseURL, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    { name: 'contract', testMatch: 'contract/**/*.spec.ts' },
    { name: 'browser', testMatch: 'e2e/**/*.spec.ts', use: { channel: 'chrome' } },
    ...(process.env.CROSS_APP_WEBKIT === 'true'
      ? [{ name: 'webkit', testMatch: 'webkit/**/*.spec.ts', use: { browserName: 'webkit' as const } }] : []),
  ],
  webServer: {
    command: 'sh scripts/serve-cross-app-fixture.sh',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { CROSS_APP_PORT: port },
    url: baseURL + '/up',
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
  },
});

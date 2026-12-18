import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { test as base } from '@playwright/test';

export * from '@playwright/test';

async function portIsAvailable(port: number) {
  return new Promise<boolean>((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

export const test = base.extend<{ isolatedServer: void; directoryExportFixture: boolean; teamWorkspaceFixture: boolean }>({
  directoryExportFixture: [false, { option: true }],
  teamWorkspaceFixture: [false, { option: true }],
  isolatedServer: [async ({ baseURL, directoryExportFixture, teamWorkspaceFixture }, runFixture) => {
    if (!baseURL) throw new Error('The cross-app fixture requires a base URL.');
    const port = Number(new URL(baseURL).port);
    if (!await portIsAvailable(port)) throw new Error(`The cross-app fixture port ${port} is already in use.`);
    const server = spawn('sh', ['scripts/serve-cross-app-fixture.sh'], {
      cwd: process.cwd(),
      env: {
        ...process.env, CROSS_APP_PORT: String(port),
        CROSS_APP_DIRECTORY_EXPORT: String(directoryExportFixture), CROSS_APP_TEAM_WORKSPACE: String(teamWorkspaceFixture),
      },
      detached: true,
      stdio: 'ignore',
    });
    let portReleased: boolean;
    try {
      const deadline = Date.now() + 30_000;
      while (true) {
        if (server.exitCode !== null || server.signalCode !== null) throw new Error('The cross-app fixture exited during startup.');
        try {
          const response = await fetch(new URL('/up', baseURL), { signal: AbortSignal.timeout(1000) });
          if (response.ok) break;
        } catch { /* Wait for the disposable server. */ }
        if (Date.now() >= deadline) throw new Error('The cross-app fixture did not become ready.');
        await delay(100);
      }
      await runFixture();
    } finally {
      if (server.pid && server.exitCode === null && server.signalCode === null) {
        const exited = new Promise<void>((resolve) => server.once('exit', () => resolve()));
        server.kill('SIGTERM');
        await exited;
      }
      const deadline = Date.now() + 5_000;
      portReleased = await portIsAvailable(port);
      while (!portReleased && Date.now() < deadline) {
        await delay(50);
        portReleased = await portIsAvailable(port);
      }
    }
    if (!portReleased) throw new Error(`The cross-app fixture did not release port ${port}.`);
  }, { auto: true, timeout: 45_000 }],
});

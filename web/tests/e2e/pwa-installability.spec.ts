import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
const prefix = segment ? `/${segment}` : '';

test('serves the tab icon and crawler policy before JavaScript runs', async ({ browser, request }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const document = await page.goto(prefix + '/login');
    expect(document?.ok()).toBe(true);
    const directives = 'noindex, nofollow, nosnippet, noimageindex';
    expect(document?.headers()['x-robots-tag']).toBe(directives);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', directives);
    const icon = page.locator('link[rel="icon"]');
    await expect(icon).toHaveAttribute('href', '/portal-assets/icons/icon-192.png');
    const image = await request.get('/portal-assets/icons/icon-192.png');
    expect(image.ok()).toBe(true);
    expect(image.headers()['content-type']).toContain('image/png');

    const robots = await request.get('/robots.txt');
    expect(robots.ok()).toBe(true);
    expect(robots.headers()['content-type']).toContain('text/plain');
    expect(await robots.text()).toMatch(/User-agent: GPTBot\r?\n[\s\S]*User-agent: Google-Extended\r?\n[\s\S]*Disallow: \/\s*$/u);
  } finally {
    await context.close();
  }
});

test('publishes an installable standalone Portal with a scoped authenticated start page', async ({ request, baseURL }) => {
  // Reserve time for starting a fresh persistent Chrome profile in addition to the journey.
  test.setTimeout(60_000);
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Use the disposable browser fixture.');

  // Ordinary Playwright contexts are incognito and cannot install an app.
  const profile = await mkdtemp(join(tmpdir(), 'portal-pwa-chrome-'));
  try {
    const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true });
    try {
      const page = context.pages()[0] ?? await context.newPage();
      await page.goto(prefix + '/dashboard?lang=en');
      await expect(page).toHaveURL(baseURL + prefix + '/login?lang=en');
      const link = page.locator('link[rel="manifest"]');
      await expect(link).toHaveAttribute('href', prefix + '/manifest.webmanifest');

      const response = await request.get(prefix + '/manifest.webmanifest');
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toContain('application/manifest+json');
      const manifest = await response.json() as { name: string; short_name: string; id: string; start_url: string; scope: string; display: string; icons: { src: string; sizes: string }[] };
      const name = process.env.APP_NAME ?? 'Laravel Portal Starter Kit';
      await expect(page).toHaveTitle('Sign in - ' + name);
      expect([manifest.name, manifest.short_name]).toEqual([name, name]);
      expect(manifest.display).toBe('standalone');
      expect(new URL(manifest.id, response.url()).href).toBe(baseURL + prefix + '/');
      expect(response.headers()['cache-control']).toContain('no-cache');
      expect(new URL(manifest.scope, response.url()).href).toBe(baseURL + prefix + '/');
      expect(new URL(manifest.start_url, response.url()).href).toBe(baseURL + prefix + '/dashboard');
      expect(manifest.icons.map(({ sizes }) => sizes)).toEqual(['192x192', '512x512']);
      expect(manifest.icons.map(({ src }) => src)).toEqual(['/portal-assets/icons/icon-192.png', '/portal-assets/icons/icon-512.png']);
      expect(await request.get(prefix + '/portal.webmanifest').then((result) => result.status())).toBe(404);
      expect(await request.get((prefix ? '' : '/portal') + '/manifest.webmanifest').then((result) => result.status())).toBe(404);

      for (const icon of manifest.icons) {
        const file = await request.get(icon.src);
        expect(file.headers()['content-type']).toContain('image/png');
        const png = await file.body();
        const size = Number(icon.sizes.split('x')[0]);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
      }

      const chrome = await context.newCDPSession(page);
      const appManifest = await chrome.send('Page.getAppManifest');
      expect(appManifest.url).toBe(response.url());
      expect(appManifest.errors).toEqual([]);
      const install = await chrome.send('Page.getInstallabilityErrors');
      expect(install.installabilityErrors).toEqual([]);
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);

      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

      const relaunch = await context.newPage();
      await relaunch.goto(new URL(manifest.start_url, response.url()).href + '?lang=en');
      await expect(relaunch.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
      await relaunch.getByRole('button', { name: 'Account menu' }).click();
      await relaunch.getByRole('button', { name: 'Sign out', exact: true }).click();
      await relaunch.getByRole('alertdialog', { name: 'Sign out of Portal?' }).getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(relaunch).toHaveURL(baseURL + prefix + '/login?lang=en');

      await page.goto(prefix + '/dashboard?lang=en');
      await expect(page).toHaveURL(baseURL + prefix + '/login?lang=en');
    } finally {
      await context.close();
    }
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});

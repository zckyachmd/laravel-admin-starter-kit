import { expect, test, type Page } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
type Presentation = { title: string; lang: string };
type InstrumentedDocument = Document & { presentations: Presentation[] };

async function trackPresentation(page: Page) {
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'title')!;
    const target = document as InstrumentedDocument;
    target.presentations = [];
    Object.defineProperty(document, 'title', {
      ...descriptor,
      set(title: string) {
        target.presentations.push({ title, lang: document.documentElement?.lang ?? '' });
        descriptor.set?.call(document, title);
      },
    });
  });
}

function presentations(page: Page) {
  return page.evaluate(() => (document as InstrumentedDocument).presentations);
}

for (const variant of ['explicit', 'saved guest', 'device while storage denied', 'English device without storage entry'] as const) {
  test('cold boot uses correct guest title and language for ' + variant, async ({ page }) => {
    await trackPresentation(page);
    await page.addInitScript((mode) => {
      if (location.origin === 'null') return;
      Object.defineProperty(navigator, 'languages', { value: mode === 'device while storage denied' ? ['fr-FR', 'id-ID'] : ['en-US'] });
      if (mode === 'saved guest') localStorage.setItem('portal.auth.language', 'id');
      if (mode === 'device while storage denied') Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    }, variant);
    let resume = () => {};
    const held = new Promise<void>((resolve) => { resume = resolve; });
    await page.route('**/assets/index-*.js', async (route) => { await held; await route.continue(); });
    const indonesia = variant !== 'English device without storage entry';
    try {
      await page.goto(prefix + '/login' + (variant === 'explicit' ? '?lang=id' : ''), { waitUntil: 'commit' });
      await expect(page).toHaveTitle(indonesia ? 'Aplikasi' : 'Application');
      await expect(page.locator('html')).toHaveAttribute('lang', indonesia ? 'id' : 'en');
    } finally { resume(); }

    await expect(page).toHaveTitle(indonesia ? /^Masuk - / : /^Sign in - /);
    expect((await presentations(page)).map(({ lang }) => lang)).toEqual(expect.arrayContaining([indonesia ? 'id' : 'en']));
    expect((await presentations(page)).every(({ lang }) => lang === (indonesia ? 'id' : 'en'))).toBe(true);
  });
}

test('authenticated Indonesian does not briefly get English titles on reload or workspace navigation', async ({ page }) => {
  test.setTimeout(60_000);
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trackPresentation(page);
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('second-browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await page.goto(prefix + '/account#account-appearance');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Bahasa Indonesia' }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page).toHaveTitle(/^Akun - /);
  const brand = await page.evaluate(() => localStorage.getItem('starter:public-app-name'));
  expect(brand).toBeTruthy();

  let resume = () => {};
  const held = new Promise<void>((resolve) => { resume = resolve; });
  let requested = false;
  await page.route('**/api/v1/auth/session', async (route) => {
    if (route.request().headers().prefer === 'include-account-preferences') {
      requested = true;
      await held;
    }
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: 'commit' });
    await expect.poll(() => requested).toBe(true);
    await expect(page).toHaveTitle(brand!);
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toHaveCount(0);
  } finally { resume(); }
  await expect(page).toHaveTitle(/^Akun - /);

  await page.getByRole('region', { name: 'Ruang kerja' }).getByRole('link', { name: 'Dasbor', exact: true }).click();
  await expect(page).toHaveTitle(/^Dasbor - /);
  const titles = (await presentations(page)).map(({ title }) => title);
  expect(titles).toContain('Akun - ' + brand);
  expect(titles).toContain('Dasbor - ' + brand);
  expect(titles).not.toContain('Dashboard - ' + brand);
  expect(titles).not.toContain('Account - ' + brand);
  const pageWrites = (await presentations(page)).filter(({ title }) => title.includes(' - '));
  expect(pageWrites.every(({ lang }) => lang === 'id')).toBe(true);

  await page.getByRole('button', { name: 'Menu akun' }).click();
  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Keluar dari Portal?' }).getByRole('button', { name: 'Keluar' }).click();
  await expect(page).toHaveTitle(/^Sign in - /);
  expect(await page.evaluate(() => localStorage.getItem('portal.auth.language'))).toBeNull();
  const writesBeforeSwitch = (await presentations(page)).length;
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveTitle(/^Dashboard - /, { timeout: 15_000 });
  expect((await presentations(page)).slice(writesBeforeSwitch).every(({ lang }) => lang === 'en')).toBe(true);
});

test('unavailable and not-found pages publish their own localized title without login fallback', async ({ page }) => {
  await trackPresentation(page);
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ status: 503 }));
  await page.goto(prefix + '/login?lang=id');
  await expect(page).toHaveTitle(/^Akses belum bisa diperiksa - /);
  expect((await presentations(page)).map(({ title }) => title)).not.toContain('Masuk - Aplikasi');
  await page.unroute('**/api/v1/auth/capabilities');
  await page.goto(prefix + '/missing-page?lang=id');
  await expect(page).toHaveTitle(/^Halaman tidak ditemukan - /);
  expect((await presentations(page)).every(({ lang }) => lang === 'id')).toBe(true);
});

test('cold offline HTML selects device language before mounting controls', async ({ page }) => {
  await trackPresentation(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['fr-FR', 'id-ID'] });
  });
  await page.route('**/api/v1/health', (route) => route.fulfill({ status: 503 }));
  await page.goto(prefix + '/offline.html');
  await expect(page).toHaveTitle(/^Koneksi terputus(?: · .+)?$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  const writes = await presentations(page);
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.every(({ title, lang }) => title.startsWith('Koneksi terputus') && lang === 'id')).toBe(true);
});

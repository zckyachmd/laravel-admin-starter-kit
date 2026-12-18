import { fixtureId } from '../support/fixture-id';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PasswordPanel } from '@/features/account/components/password-panel';
import { ProfilePanel } from '@/features/account/components/profile-panel';
import { SessionsPanel } from '@/features/account/components/sessions-panel';
import { workspaceFixture } from '../support/workspace-fixture';
import { usePreferences } from '@/features/account/hooks/use-preferences';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });
vi.mock('@/features/account/components/profile-panel', { spy: true });
vi.mock('@/features/account/components/password-panel', { spy: true });
vi.mock('@/features/account/components/sessions-panel', { spy: true });

test('mounts only the active account section and guards duplicate actions', async () => {
  const identity = { id: fixtureId(1), name: 'Saved Name', email: 'admin@example.test', navigation: { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true } };
  const updateIdentity = vi.fn();
  const passwordChanged = vi.fn();
  async function render(hash = '') {
    vi.mocked(usePreferences).mockReturnValueOnce({
      preferences: { locale: 'en', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, coolingDown: false,
      selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
    });
    const stream = await renderToReadableStream(await workspaceFixture('/account' + hash, { identity, updateIdentity, passwordChanged }));
    await stream.allReady;
    return new Response(stream).text();
  }
  const markup = await render();
  expect(markup).toContain('>Account</h1>');
  expect(markup).toMatch(/<strong title="Saved Name">Saved Name<\/strong>/);
  expect(markup).toContain('>Account identity</h2>');
  expect(markup).toContain('>Related settings</h2>');
  expect(markup).toMatch(/class="account-row account-related-link" href="[^"]*#account-security"/);
  expect(markup).toContain('class="account-identity-grid"');
  expect(markup).not.toContain('>Sign-in methods</h2>');
  expect(markup).not.toContain('>Devices and sessions</h2>');

  const profile = vi.mocked(ProfilePanel).mock.calls.at(-1)![0];
  expect(profile.identity).toEqual(identity);
  expect(profile.updateIdentity).toBe(updateIdentity);
  let finishSave!: () => void;
  const saving = profile.runSave(() => new Promise<void>((resolve) => { finishSave = resolve; }));
  const duplicate = vi.fn(async () => {});
  await profile.runSave(duplicate);
  expect(duplicate).not.toHaveBeenCalled();
  finishSave();
  await saving;
  await profile.runSave(duplicate);
  expect(duplicate).toHaveBeenCalledTimes(1);

  const security = await render('#account-security');
  expect(security).toContain('>Sign-in methods</h2>');
  expect(security).not.toContain('>Account identity</h2>');
  expect(vi.mocked(PasswordPanel).mock.calls.at(-1)![0].passwordChanged).toBe(passwordChanged);

  const sessions = await render('#account-sessions');
  expect(sessions).toContain('>Devices and sessions</h2>');
  expect(sessions).not.toContain('>Sign-in methods</h2>');
  expect(vi.mocked(SessionsPanel).mock.calls.at(-1)![0].runRevoke).toBeTypeOf('function');
});

test.each([
  ['/dashboard?lang=en', 'id', 'en', '?lang=en'],
  ['/dashboard?lang=id', 'en', 'id', '?lang=id'],
  ['/dashboard?lang=unsupported', 'id', 'id', ''],
  ['/dashboard', 'id', 'id', ''],
] as const)('uses only a valid URL override for links from %s', async (url, locale, display, query) => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale, theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, coolingDown: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const markup = renderToStaticMarkup(await workspaceFixture(url));
  expect(markup).toContain(`class="portal-workspace" lang="${display}"`);
  expect(markup).toContain(`href="/users${query}"`);
});

test('provides a closed mobile menu and a localized landmark and current location', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, coolingDown: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const markup = renderToStaticMarkup(await workspaceFixture('/users?lang=id'));

  expect(markup).toContain('href="#portal-workspace-content">Lewati ke konten</a>');
  expect(markup).toContain('id="portal-workspace-content" tabindex="-1"');
  const mobileMenu = markup.match(/<button[^>]*portal-shell-mobile-toggle[^>]*>/)?.[0];
  expect(mobileMenu).toContain('aria-label="Menu"');
  expect(mobileMenu).toContain('aria-haspopup="dialog"');
  expect(mobileMenu).toContain('aria-expanded="false"');
  expect(markup).not.toContain('data-slot="sheet-content"');
  expect(markup).toContain('class="portal-nav-groups portal-nav-scroll" aria-label="Navigasi utama"');
  const breadcrumb = markup.match(/<nav[^>]+aria-label="Lokasi halaman">.*?<\/nav>/)?.[0] ?? '';
  const homeCrumb = breadcrumb.match(/<a[^>]+href="\/dashboard\?lang=id"[^>]*>.*?<\/a>/)?.[0];
  expect(homeCrumb).toContain('<span>Dasbor</span>');
  expect(homeCrumb).toMatch(/<svg(?=[^>]*aria-hidden="true")(?=[^>]*portal-breadcrumb-home)[^>]*>/);
  expect(breadcrumb).toContain('<span>Akses</span>');
  expect(breadcrumb).toContain('aria-current="page" title="Pengguna">Pengguna</span>');
  expect(markup).toMatch(/<a aria-current="page"[^>]+href="\/users\?lang=id"/);
  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/dashboard/);
});

import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { PasswordPanel } from '@/features/account/components/password-panel';
import { ProfilePanel } from '@/features/account/components/profile-panel';
import { SessionsPanel } from '@/features/account/components/sessions-panel';
import { Workspace } from '@/app/portal-workspace';
import { usePreferences } from '@/features/account/hooks/use-preferences';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });
vi.mock('@/features/account/components/profile-panel', { spy: true });
vi.mock('@/features/account/components/password-panel', { spy: true });
vi.mock('@/features/account/components/sessions-panel', { spy: true });

test('composes the account panels with the current identity and a shared action guard', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'en', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const identity = { id: 1, name: 'Saved Name', email: 'admin@example.test' };
  const updateIdentity = vi.fn();
  const passwordChanged = vi.fn();
  const stream = await renderToReadableStream(
    <MemoryRouter initialEntries={['/account']}>
      <Workspace identity={identity} locale="en" busy={false}
        signOut={vi.fn()} updateIdentity={updateIdentity} expireSession={vi.fn()} passwordChanged={passwordChanged} page="account" />
    </MemoryRouter>,
  );

  await stream.allReady;
  const markup = await new Response(stream).text();

  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/users"/);
  expect(markup).toContain('>Account</h1>');
  expect(markup).toContain('<strong>Saved Name</strong>');
  expect(markup).toContain('<h2>Account</h2>');
  expect(markup).toContain('>Security</h2>');

  expect(markup).toContain('>Recent sessions</h2>');

  const sessions = vi.mocked(SessionsPanel).mock.calls[0]![0];
  const profile = vi.mocked(ProfilePanel).mock.calls[0]![0];
  const password = vi.mocked(PasswordPanel).mock.calls[0]![0];
  expect(profile.identity).toEqual(identity);
  expect(profile.updateIdentity).toBe(updateIdentity);
  expect(password.passwordChanged).toBe(passwordChanged);

  let finishSave!: () => void;
  const save = new Promise<void>((resolve) => { finishSave = resolve; });
  const saving = profile.runSave(() => save);
  const changePassword = vi.fn(async () => {});
  await password.runSave(changePassword);
  expect(changePassword).not.toHaveBeenCalled();

  const revoke = vi.fn(async () => {});
  await sessions.runRevoke(revoke);
  expect(revoke).not.toHaveBeenCalled();

  finishSave();
  await saving;
  await password.runSave(changePassword);
  expect(changePassword).toHaveBeenCalledTimes(1);

  let finishRevoke!: () => void;
  const revoking = sessions.runRevoke(() => new Promise<void>((resolve) => { finishRevoke = resolve; }));
  await profile.runSave(revoke);
  await password.runSave(revoke);
  expect(revoke).not.toHaveBeenCalled();
  finishRevoke();
  await revoking;
  await sessions.runRevoke(revoke);
  expect(revoke).toHaveBeenCalledTimes(1);
});

test.each([
  ['/dashboard?lang=en', 'id', 'en', '?lang=en'],
  ['/dashboard?lang=id', 'en', 'id', '?lang=id'],
  ['/dashboard?lang=unsupported', 'id', 'id', ''],
  ['/dashboard', 'id', 'id', ''],
] as const)('uses only a valid URL override for links from %s', (url, locale, display, query) => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale, theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const markup = renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <Workspace identity={{ id: 1, name: 'Test Admin', email: 'admin@example.test' }} locale="en" busy={false}
        signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />
    </MemoryRouter>,
  );
  expect(markup).toContain(`class="portal-workspace" lang="${display}"`);
  expect(markup).toContain(`href="/users${query}"`);
});

test('provides a closed mobile menu and a localized landmark and current location', () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const markup = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/users?lang=id']}>
      <Workspace identity={{ id: 1, name: 'Test Admin', email: 'admin@example.test' }} locale="en" busy={false}
        signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} page="users" />
    </MemoryRouter>,
  );

  expect(markup).toContain('href="#portal-workspace-content">Lewati ke konten</a>');
  expect(markup).toContain('id="portal-workspace-content" tabindex="-1"');
  expect(markup).toContain('<dialog class="portal-drawer"');
  expect(markup).not.toContain('<dialog open');
  expect(markup).toContain('class="portal-nav-groups portal-nav-scroll" aria-label="Navigasi utama"');
  expect(markup).toContain('aria-label="Lokasi halaman"><span>Administrasi</span>');
  expect(markup).toContain('<span aria-current="page">Daftar Pengguna</span>');
  expect(markup).toMatch(/<a aria-current="page"[^>]+href="\/users\?lang=id"/);
  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/dashboard/);
});

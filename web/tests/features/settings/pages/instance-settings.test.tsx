import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { Workspace } from '@/app/portal-workspace';
import { usePreferences } from '@/features/account/hooks/use-preferences';

import { changedSettings, SettingsProofDialog, SettingsSwitches } from '@/features/settings/pages/instance-settings';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });

const labels = (name: string, description = 'Fixture description') => ({
  en: { name: 'Fixture label', description: 'Fixture description' },
  id: { name, description },
});

const settings = {
  team_invitations: { enabled: false, available: false, labels: labels('Undangan tim') },
  team_direct_add: { enabled: false, available: false, labels: labels('Tambahkan anggota tanpa undangan') },
  member_invitations: { enabled: false, available: true, labels: labels('Undangan anggota', 'undangan penyiapan akun baru') },
  role_definitions: { enabled: true, available: true, labels: labels('Definisi peran khusus') },
  role_assignments: { enabled: false, available: false, labels: labels('Penetapan peran khusus') },
};

test('only sends changed settings permitted by the deployment', () => {
  expect(changedSettings(settings, { role_definitions: true, member_invitations: true, role_assignments: true }))
    .toEqual({ member_invitations: true });
});

test('renders all three localized switches and makes deployment restriction read only', () => {
  const html = renderToStaticMarkup(<SettingsSwitches locale="id" settings={settings} draft={{ role_assignments: true }} change={vi.fn()} />);
  expect(html.match(/role="switch"/g)).toHaveLength(3);
  expect(html).toContain('Undangan anggota');
  expect(html).toContain('undangan penyiapan akun baru');
  expect(html).toContain('Definisi peran khusus');
  expect(html).toContain('Tidak tersedia pada deployment ini.');
  expect(html).toMatch(/<input id="[^"]*role_assignments"[^>]*disabled=""/);
});

test('shows the Team Invitations control separately when its deployment is enabled', () => {
  const available = { ...settings, team_invitations: { ...settings.team_invitations, enabled: true, available: true } };
  const html = renderToStaticMarkup(<SettingsSwitches locale="id" settings={available} draft={{}} change={vi.fn()} />);
  expect(html).toContain('Undangan tim');
  expect(html).toContain('Undangan anggota');
  expect(html).not.toContain('Tambahkan anggota tanpa undangan');
  expect(changedSettings(available, { team_invitations: false })).toEqual({ team_invitations: false });
});

test('direct membership is hidden without a deployment ceiling and is off by default when available', () => {
  const hidden = renderToStaticMarkup(<SettingsSwitches locale="id" settings={settings} draft={{}} change={vi.fn()} />);
  expect(hidden).not.toContain('Tambahkan anggota tanpa undangan');
  expect(changedSettings(settings, { team_direct_add: true })).toEqual({});
  const available = { ...settings, team_direct_add: { ...settings.team_direct_add, available: true } };
  const shown = renderToStaticMarkup(<SettingsSwitches locale="id" settings={available} draft={{}} change={vi.fn()} />);
  expect(shown).toContain('Tambahkan anggota tanpa undangan');
  const directSwitch = shown.match(/<input id="[^"]*team_direct_add"[^>]*>/)?.[0];
  expect(directSwitch).toContain('role="switch"');
  expect(directSwitch).not.toContain(' checked="');
  expect(changedSettings(available, { team_direct_add: true })).toEqual({ team_direct_add: true });
});

test('proof dialog summarizes updates and asks for enrolled authenticator when required', () => {
  const html = renderToStaticMarkup(<SettingsProofDialog locale="id" settings={settings} changes={{ member_invitations: true, role_definitions: false }}
    requiresTotp close={vi.fn()} reload={vi.fn()} expireSession={vi.fn()} onSaved={vi.fn()} />);
  expect(html).toContain('Undangan anggota:');
  expect(html).toContain('Definisi peran khusus:');
  expect(html).not.toContain('Penetapan peran khusus:');
  expect(html).toContain('name="password"');
  expect(html).toContain('name="totp_code"');
});

test('mounts settings on its authenticated workspace entry and preserves the locale', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const stream = await renderToReadableStream(<MemoryRouter initialEntries={['/settings?lang=id']}>
    <Workspace identity={{ id: 1, name: 'Fixture', email: 'fixture@example.test' }} locale="id" page="settings" busy={false}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />
  </MemoryRouter>);
  await stream.allReady;
  const html = await new Response(stream).text();

  expect(html).toContain('>Pengaturan Instans</h1>');
  expect(html).toMatch(/<a aria-current="page"[^>]+href="\/settings\?lang=id"/);
  expect(html).toContain('Memuat pengaturan instans');
});

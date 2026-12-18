import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { workspaceFixture } from '../../../support/workspace-fixture';
import { usePreferences } from '@/features/account/hooks/use-preferences';

import { changedSettings, membershipMode, setMembershipMode, SettingsProofSummary, SettingsSwitches } from '@/features/settings/pages/instance-settings';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });

const labels = (name: string, description = 'Fixture description') => ({
  en: { name: 'Fixture label', description: 'Fixture description' },
  id: { name, description },
});

const settings = {
  team_invitations: { enabled: false, available: false, labels: labels('Undangan tim') },
  team_direct_add: { enabled: false, available: false, labels: labels('Tambahkan anggota tanpa undangan') },
  role_definitions: { enabled: true, available: true, labels: labels('Definisi peran khusus') },
  role_assignments: { enabled: false, available: false, labels: labels('Penetapan peran khusus') },
};

test('only sends changed settings permitted by the deployment', () => {
  expect(changedSettings(settings, { role_definitions: false, role_assignments: true }))
    .toEqual({ role_definitions: false });
});

test('renders the two role switches and makes deployment restriction read only', () => {
  const html = renderToStaticMarkup(<SettingsSwitches locale="id" settings={settings} draft={{ role_assignments: true }} change={vi.fn()} changeMembership={vi.fn()} />);
  expect(html.match(/role="switch"/g)).toHaveLength(2);
  expect(html).toContain('Definisi peran khusus');
  expect(html).toContain('Tidak tersedia pada deployment ini.');
  expect(html).toMatch(/<input id="[^"]*role_assignments"[^>]*disabled=""/);
});

test('renders a single global membership selector in English and Indonesian without inventing a legacy choice', () => {
  const available = {
    ...settings,
    team_direct_add: { ...settings.team_direct_add, available: true },
    team_invitations: { ...settings.team_invitations, available: true },
  };
  for (const locale of ['en', 'id'] as const) {
    const html = renderToStaticMarkup(<SettingsSwitches locale={locale} settings={available} draft={{}}
      change={vi.fn()} changeMembership={vi.fn()} />);
    expect(html.match(/<select /g)).toHaveLength(1);
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).toContain(locale === 'en' ? 'Membership admission' : 'Cara menambah anggota');
    expect(html).toContain(locale === 'en' ? 'Add directly' : 'Tambah langsung');
    expect(html).toContain(locale === 'en' ? 'Invite member' : 'Undang anggota');
    expect(html).toMatch(/<option value=""[^>]*selected=""/);
  }
  const hiddenByDeployment = renderToStaticMarkup(<SettingsSwitches locale="en" settings={settings} draft={{}}
    change={vi.fn()} changeMembership={vi.fn()} />);
  expect(hiddenByDeployment).toMatch(/<select [^>]*disabled=""/);
  expect(hiddenByDeployment).not.toContain('Add directly');
  expect(hiddenByDeployment).not.toContain('Invite member');
  expect(changedSettings(settings, setMembershipMode(settings, {}, 'direct'))).toEqual({});
});

test('switches mode atomically and preserves existing invitation lifecycle in direct mode', () => {
  const available = {
    ...settings,
    team_direct_add: { ...settings.team_direct_add, enabled: true, available: true },
    team_invitations: { ...settings.team_invitations, available: true },
  };
  expect(membershipMode(available)).toBe('direct');
  const invite = setMembershipMode(available, { role_definitions: false }, 'invite');
  expect(changedSettings(available, invite)).toEqual({
    role_definitions: false, team_direct_add: false, team_invitations: true,
  });
  expect(membershipMode(available, invite)).toBe('invite');
  const direct = setMembershipMode(available, invite, 'direct');
  expect(changedSettings(available, direct)).toEqual({ role_definitions: false });
  const invitationOnly = { ...available, team_direct_add: { enabled: false, available: true, labels: labels('Direct') },
    team_invitations: { ...available.team_invitations, enabled: true } };
  expect(changedSettings(invitationOnly, setMembershipMode(invitationOnly, {}, 'direct'))).toEqual({ team_direct_add: true });
  expect(membershipMode(invitationOnly, { team_direct_add: true })).toBe('direct');
});

test('proof review names the effective membership mode once and keeps role change summaries', () => {
  const available = {
    ...settings,
    team_direct_add: { ...settings.team_direct_add, enabled: true, available: true },
    team_invitations: { ...settings.team_invitations, available: true },
  };
  const html = renderToStaticMarkup(<SettingsProofSummary locale="id" settings={available}
    changes={{ role_definitions: false, team_direct_add: false, team_invitations: true }} />);
  expect(html).toContain('Cara menambah anggota:');
  expect(html).toContain('Undang anggota');
  expect(html).toContain('Definisi peran khusus:');
  expect(html).not.toContain('Penetapan peran khusus:');
  expect(html).not.toContain('Undangan tim:');
  expect(html).not.toContain('Tambahkan anggota tanpa undangan:');
});

test('mounts settings on its authenticated workspace entry and preserves the locale', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, coolingDown: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const stream = await renderToReadableStream(await workspaceFixture('/settings?lang=id', { locale: 'id' }));
  await stream.allReady;
  const html = await new Response(stream).text();

  expect(html).toContain('>Pengaturan Instans</h1>');
  expect(html).toMatch(/<a aria-current="page"[^>]+href="\/settings\?lang=id"/);
  expect(html).toContain('Memuat pengaturan instans');
});

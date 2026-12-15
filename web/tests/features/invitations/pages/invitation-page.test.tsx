import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { InvitationPage } from '@/features/invitations/pages/invitation-page';
import { UserInvitationActions } from '@/features/invitations/components/user-invitation-actions';
import { workspacePaths } from '@/app/portal-paths';

test.each([
  ['id', 'Perlu penyiapan', 'Kirim undangan via email', 'Salin tautan undangan'],
  ['en', 'Setup required', 'Email invitation', 'Copy invitation link'],
] as const)('shows explicit separate options in %s only for setup-required accounts', (locale, setup, email, copy) => {
  const user = { id: 5, name: 'Synthetic User' };
  expect(renderToStaticMarkup(<UserInvitationActions locale={locale} user={user} available disabled={false} expireSession={vi.fn()} />)).toBe('');
  const markup = renderToStaticMarkup(
    <UserInvitationActions locale={locale} user={{ ...user, requires_setup: true }} available disabled={false} expireSession={vi.fn()} />,
  );
  expect(markup).toContain(setup);
  expect(markup).toContain(email);
  expect(markup).toContain(copy);
  const notAvailable = renderToStaticMarkup(
    <UserInvitationActions locale={locale} user={{ ...user, requires_setup: true }} available={false} disabled={false} expireSession={vi.fn()} />,
  );
  expect(notAvailable).toContain(setup);
  expect(notAvailable).not.toContain(email);
  expect(notAvailable).not.toContain(copy);
});

test('a fresh invitation has a new password form, portal sign-in link, and no rendered token', () => {
  const token = 'a'.repeat(64);
  const markup = renderToStaticMarkup(<MemoryRouter><InvitationPage locale="id" token={token} clearToken={vi.fn()} /></MemoryRouter>);
  expect(markup).toContain('Konfirmasi kata sandi baru');
  expect(markup).toContain('autoComplete="new-password"');
  expect(markup).toContain(`href="${workspacePaths.login}?lang=id"`);
  expect(markup).not.toContain(token);
});

test('a missing fragment only offers a route back to portal sign-in', () => {
  const markup = renderToStaticMarkup(<MemoryRouter><InvitationPage locale="en" clearToken={vi.fn()} /></MemoryRouter>);
  expect(markup).toContain('missing or invalid');
  expect(markup).not.toContain('<form');
});

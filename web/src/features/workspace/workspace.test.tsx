import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Workspace } from './workspace';

test.each([
  ['en', 'Display name', 'Email address', 'Save display name'],
  ['id', 'Nama tampilan', 'Alamat email', 'Simpan nama tampilan'],
] as const)('renders the labeled profile controls on the Dashboard in %s', (locale, name, email, save) => {
  const identity = { id: 1, name: 'Example Admin', email: 'admin@example.test' };
  const markup = renderToStaticMarkup(
    <Workspace identity={identity} locale={locale} busy={false}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />,
  );

  expect(markup).toContain(`<label class="admin-field"><span>${name}</span><input`);
  expect(markup).toContain(`<label class="admin-field"><span>${email}</span><input`);
  expect(markup).toMatch(/<input[^>]+type="email"[^>]+readOnly=""[^>]+value="admin@example.test"/);
  expect(markup).toContain(`type="submit">${save}</button>`);
});

test.each([
  ['en', 'Security', 'Current password', 'New password', 'Confirm new password', 'ends all existing sign-ins'],
  ['id', 'Keamanan', 'Kata sandi saat ini', 'Kata sandi baru', 'Konfirmasi kata sandi baru', 'mengakhiri semua sesi masuk'],
] as const)('renders localized Security controls and the sign-in warning in %s', (locale, heading, current, replacement, confirmation, warning) => {
  const identity = { id: 1, name: 'Example Admin', email: 'admin@example.test' };
  const markup = renderToStaticMarkup(
    <Workspace identity={identity} locale={locale} busy={false}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />,
  );

  expect(markup).toMatch(new RegExp(`<section class="admin-panel" aria-labelledby="[^"]+"><h2 id="[^"]+">${heading}</h2>`));
  expect(markup).toContain(warning);
  expect(markup).toMatch(new RegExp(`<span>${current}</span><input[^>]+type="password"[^>]+autoComplete="current-password"[^>]+name="current_password"`));
  expect(markup).toMatch(new RegExp(`<span>${replacement}</span><input[^>]+type="password"[^>]+autoComplete="new-password"[^>]+name="password"`));
  expect(markup).toMatch(new RegExp(`<span>${confirmation}</span><input[^>]+type="password"[^>]+autoComplete="new-password"[^>]+name="password_confirmation"`));
});

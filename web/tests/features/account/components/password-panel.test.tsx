import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PasswordPanel } from '@/features/account/components/password-panel';

test.each([
  ['en', 'Security', 'Current password', 'New password', 'Confirm new password', 'ends all existing sign-ins'],
  ['id', 'Keamanan', 'Kata sandi saat ini', 'Kata sandi baru', 'Konfirmasi kata sandi baru', 'mengakhiri semua sesi masuk'],
] as const)('renders localized Security controls and the sign-in warning in %s', (locale, heading, current, replacement, confirmation, warning) => {
  const markup = renderToStaticMarkup(
    <PasswordPanel locale={locale} controlsDisabled={false} changing={false}
      expireSession={vi.fn()} passwordChanged={vi.fn()} runSave={async () => {}} />,
  );

  expect(markup).toMatch(new RegExp(`<section class="portal-panel" aria-labelledby="[^"]+"><h2 id="[^"]+">${heading}</h2>`));
  expect(markup).toContain(warning);
  expect(markup).toMatch(new RegExp(`<span>${current}</span><input[^>]+type="password"[^>]+autoComplete="current-password"[^>]+name="current_password"`));
  expect(markup).toMatch(new RegExp(`<span>${replacement}</span><input[^>]+type="password"[^>]+autoComplete="new-password"[^>]+name="password"`));
  expect(markup).toMatch(new RegExp(`<span>${confirmation}</span><input[^>]+type="password"[^>]+autoComplete="new-password"[^>]+name="password_confirmation"`));
});

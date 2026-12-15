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

  for (const [label, id, name, autocomplete] of [
    [current, 'account-current-password', 'current_password', 'current-password'],
    [replacement, 'account-new-password', 'password', 'new-password'],
    [confirmation, 'account-password-confirmation', 'password_confirmation', 'new-password'],
  ]) {
    expect(markup).toContain(`<label for="${id}">${label}</label>`);
    expect(markup).toMatch(new RegExp(`<input[^>]+autoComplete="${autocomplete}"[^>]+required=""[^>]+id="${id}"[^>]+type="password"[^>]+name="${name}"`));
    expect(markup).toContain(`aria-controls="${id}" aria-label="${locale === 'en' ? 'Show password' : 'Tampilkan kata sandi'}"`);
  }
});

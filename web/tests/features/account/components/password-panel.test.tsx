import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PasswordPanel } from '@/features/account/components/password-panel';

test.each([
  ['en', 'Password', 'Change password', 'ends all existing sign-ins'],
  ['id', 'Kata sandi', 'Ubah kata sandi', 'mengakhiri semua sesi masuk'],
] as const)('renders the password method and keeps credentials behind a dialog in %s', (locale, heading, action, warning) => {
  const markup = renderToStaticMarkup(
    <PasswordPanel locale={locale} controlsDisabled={false} changing={false}
      expireSession={vi.fn()} passwordChanged={vi.fn()} runSave={async () => {}} />,
  );

  expect(markup).toContain(`>${heading}</strong>`);
  expect(markup).toContain(warning);
  expect(markup).toContain(`>${action}</button>`);
  expect(markup).not.toContain('name="current_password"');
});

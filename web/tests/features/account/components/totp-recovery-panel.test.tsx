import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpRecoveryPanel } from '@/features/account/components/totp-recovery-panel';

test.each([
  ['en', 'Authenticator backup codes', 'Regenerate backup codes'],
  ['id', 'Kode cadangan autentikator', 'Buat ulang kode cadangan'],
] as const)('offers the rotation dialog without showing inputs or codes before it opens in %s', (locale, title, action) => {
  const markup = renderToStaticMarkup(<TotpRecoveryPanel locale={locale} disabled={false} running={false} account={{ name: 'Test Account', email: 'test@example.test' }}
    run={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).not.toContain(title);
  expect(markup).toContain(action);
  expect(markup).not.toContain('name="password"');
  expect(markup).not.toContain('<ul');
});

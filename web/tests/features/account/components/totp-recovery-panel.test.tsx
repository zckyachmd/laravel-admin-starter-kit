import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpRecoveryPanel } from '@/features/account/components/totp-recovery-panel';

test.each([
  ['en', 'Authenticator backup codes', 'Current password', 'Fresh authenticator code'],
  ['id', 'Kode cadangan autentikator', 'Kata sandi saat ini', 'Kode baru dari autentikator'],
] as const)('requires both fresh proofs before displaying new codes in %s', (locale, title, password, code) => {
  const markup = renderToStaticMarkup(<TotpRecoveryPanel locale={locale} disabled={false} running={false}
    run={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).toContain(title);
  expect(markup).toContain(password);
  expect(markup).toContain(code);
  expect(markup).toMatch(/<input[^>]+type="password"[^>]+name="password"/);
  expect(markup).not.toContain('<ul');
});

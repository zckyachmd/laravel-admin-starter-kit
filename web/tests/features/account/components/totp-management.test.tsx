import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpManagement } from '@/features/account/components/totp-management';

test.each([
  ['en', 'Manage 2FA', 'Regenerate backup codes'],
  ['id', 'Kelola 2FA', 'Buat ulang kode cadangan'],
] as const)('shows a single authenticator action before opening %s', (locale, trigger, recovery) => {
  const markup = renderToStaticMarkup(<TotpManagement locale={locale} disabled={false} canRegenerate
    account={{ name: 'Test Account', email: 'test@example.test' }} recoveryBusy={false} disableBusy={false}
    runRecovery={vi.fn()} runDisable={vi.fn()} expireSession={vi.fn()} onDisabled={vi.fn()} />);
  expect(markup).toContain(trigger);
  expect(markup.match(/<button/g)).toHaveLength(1);
  expect(markup).not.toContain(recovery);
  expect(markup).not.toContain('name="password"');
});

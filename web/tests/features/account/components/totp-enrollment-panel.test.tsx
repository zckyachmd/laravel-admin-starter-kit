import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpEnrollmentPanel } from '@/features/account/components/totp-enrollment-panel';
import { createBackupCodeFile } from '@/features/account/components/totp-backup-file';

const props = {
  account: { name: 'Test Account', email: 'test@example.test' },
  controlsDisabled: false, running: false, run: vi.fn(),
  onEnrolled: vi.fn(), expireSession: vi.fn(),
};

test.each([
  ['en', 'Set up authenticator'],
  ['id', 'Siapkan autentikator'],
] as const)('offers the setup dialog without rendering credential inputs before it opens in %s', (locale, action) => {
  const markup = renderToStaticMarkup(<TotpEnrollmentPanel {...props} status="available" locale={locale} />);
  expect(markup).toContain(action);
  expect(markup).not.toContain('name="password"');
  expect(markup).not.toContain('name="code"');
});

test('an enrolled account displays status without an enrollment trigger', () => {
  const markup = renderToStaticMarkup(<TotpEnrollmentPanel {...props} status="enrolled" locale="en" />);
  expect(markup).toContain('Enter a code from your app when signing in.');
  expect(markup).toContain('>Active</span>');
  expect(markup).not.toContain('Set up authenticator');
});

test('backup download identifies the account and original generation time', () => {
  const codes = ['demoonly00-demo000000'];
  const file = createBackupCodeFile({ account: { name: 'Test Account', email: 'test@example.test' },
    codes, issuedAt: new Date('2026-12-16T06:15:00Z'), locale: 'id', timeZone: 'Asia/Jakarta' });
  expect(file.filename).toBe('backup-codes-2026-12-16.txt');
  expect(file.content).toContain('Akun: Test Account · test@example.test');
  expect(file.content).toMatch(/Dibuat pada: 16 Desember 2026.*13[.:]15/);
  expect(file.content).toContain(codes[0]);
});

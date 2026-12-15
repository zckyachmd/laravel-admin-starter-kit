import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpEnrollmentPanel } from '@/features/account/components/totp-enrollment-panel';

const props = {
  controlsDisabled: false, running: false, run: vi.fn(),
  onEnrolled: vi.fn(), expireSession: vi.fn(),
};

test.each([
  ['en', 'Current password', 'Show setup key'],
  ['id', 'Kata sandi saat ini', 'Tampilkan kunci penyiapan'],
] as const)('the setup starts with fresh password confirmation in %s', (locale, label, action) => {
  const markup = renderToStaticMarkup(<TotpEnrollmentPanel {...props} status="available" locale={locale} />);
  expect(markup).toContain(label);
  expect(markup).toContain(action);
  expect(markup).toContain('autoComplete="current-password"');
  expect(markup).not.toContain('name="code"');
});

test('an enrolled account displays status without a replacement or password form', () => {
  const markup = renderToStaticMarkup(<TotpEnrollmentPanel {...props} status="enrolled" locale="en" />);
  expect(markup).toContain('Your authenticator is enabled.');
  expect(markup).not.toContain('<form');
});

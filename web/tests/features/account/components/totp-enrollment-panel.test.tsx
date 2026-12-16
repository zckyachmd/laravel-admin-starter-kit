import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TotpEnrollmentPanel } from '@/features/account/components/totp-enrollment-panel';
import { createTotpQr } from '@/features/account/components/totp-local-qr';

const props = {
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

test('local provisioning creates a data image and does not include the key in its URL', () => {
  const qr = createTotpQr('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'portal.example.test', 'demo@example.test');
  expect(qr).toMatch(/^data:image\/gif;base64,R0lG/);
  expect(qr).not.toContain('GEZDGNBV');
  expect(qr).not.toContain('example.test');
});

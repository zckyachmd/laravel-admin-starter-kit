import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AuthenticatorForm } from '@/features/auth/components/authenticator-form';

const callbacks = { onVerify: () => {}, onChangeMethod: () => {}, onBack: () => {} };

test('uses one native OTP field and does not offer an unavailable recovery method', () => {
  const html = renderToStaticMarkup(<AuthenticatorForm locale="en" busy={false} recoveryAvailable={false} {...callbacks} />);
  expect(html.match(/<input/g)).toHaveLength(1);
  expect(html).toContain('autoComplete="one-time-code"');
  expect(html).toContain('inputMode="numeric"');
  expect(html).not.toContain('Use a recovery code');
});

test('announces an incorrect code beside the invalid input, without removing recovery', () => {
  const html = renderToStaticMarkup(<AuthenticatorForm locale="id" busy={false} recoveryAvailable notice="authenticatorInvalid" {...callbacks} />);
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('role="alert"');
  expect(html).toContain('Kode tidak cocok. Masukkan kode terbaru.');
  expect(html).not.toContain('type="radio"');
  expect(html).toContain('Gunakan kode cadangan');
  expect(html).not.toContain('Gunakan kode 2FA');
});

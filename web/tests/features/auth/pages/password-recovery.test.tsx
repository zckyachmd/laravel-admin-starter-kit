import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { RequestPasswordResetForm, ResetPasswordForm } from '@/features/auth/components/password-recovery-forms';
import { recoveryCopy } from '@/features/auth/password-recovery-copy';
import { parseRecoveryFragment, recoveryError } from '@/features/auth/password-recovery';

const link = { email: 'demo+reset@example.test', token: 'synthetic%+fixture' };

test('decodes a supplied fragment without changing the decoded values', () => {
  const fragment = '#token=synthetic%25%2Bfixture&email=demo%2Breset%40example.test';
  expect(parseRecoveryFragment(fragment)).toEqual(link);
});

test.each([
  '', '#email=demo%40example.test', '#token=fixture', '#email=&token=fixture',
  '#email=demo%40example.test&token=%20', '#email=demo%40example.test&token=fixture&token=',
])('rejects an incomplete or ambiguous fragment %j', (fragment) => {
  expect(parseRecoveryFragment(fragment)).toBeNull();
});

test.each(['en', 'id'] as const)('renders redacted errors and back/cancel controls in %s', (locale) => {
  const onBack = vi.fn();
  const reset = vi.fn();
  const request = vi.fn();
  const copy = recoveryCopy[locale];
  const missing = renderToStaticMarkup(<ResetPasswordForm locale={locale} onBack={onBack} link={null} reset={reset} />);
  expect(missing).toContain(`role="alert">${copy.invalidLink}</p>`);
  const alertId = missing.match(/<p id="([^"]+)" class="portal-error" role="alert">/)?.[1];
  expect(alertId).toBeTruthy();
  expect(missing).toContain(`type="button" aria-describedby="${alertId}">${copy.back}</button>`);
  expect(missing).not.toContain('<form');

  const valid = renderToStaticMarkup(<ResetPasswordForm locale={locale} onBack={onBack} link={link} reset={reset} />);
  expect(valid).toContain(`type="button">${copy.cancel}</button>`);
  expect(valid.match(/name="password(?:_confirmation)?"|type="submit"|type="button"/g)).toEqual([
    'name="password"', 'name="password_confirmation"', 'type="submit"', 'type="button"',
  ]);
  expect(valid).toContain('role="alert"></p><p role="status"></p><form');
  expect(valid).not.toContain(link.email);
  expect(valid).not.toContain(link.token);

  const requestMarkup = renderToStaticMarkup(<RequestPasswordResetForm locale={locale} onBack={onBack} request={request} />);
  expect(requestMarkup).toContain(`type="button">${copy.cancel}</button>`);
  expect(requestMarkup).toContain('Laravel Portal Starter Kit');
  expect(requestMarkup).not.toContain('Laravel Admin Starter Kit');
  expect(requestMarkup.match(/type="(?:email|submit|button)"/g)).toEqual([
    'type="email"', 'type="submit"', 'type="button"',
  ]);
  expect(request).not.toHaveBeenCalled();
  expect(reset).not.toHaveBeenCalled();
  expect(onBack).not.toHaveBeenCalled();
});

test.each([
  [422, 'invalidLink'], [409, 'activeSession'], [404, 'unavailable'],
  [419, 'csrf'], [429, 'limited'], [undefined, 'failed'],
])('selects local reset error copy for status %s', (status, key) => {
  expect(recoveryError(status, 'reset')).toBe(key);
});

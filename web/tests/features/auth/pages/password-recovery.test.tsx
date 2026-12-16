import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { RequestPasswordResetForm, ResetPasswordForm } from '@/features/auth/components/password-recovery-forms';
import { recoveryCopy as enRecoveryCopy } from '@/locales/en/password-recovery';
import { recoveryCopy as idRecoveryCopy } from '@/locales/id/password-recovery';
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

test.each(['en', 'id'] as const)('renders the localized recovery shell without exposing reset context in %s', (locale) => {
  const navigation = { locale, onBack: vi.fn(), onChangeLocale: vi.fn() };
  const onRequestNewLink = vi.fn();
  const reset = vi.fn();
  const request = vi.fn();
  const copy = locale === 'id' ? idRecoveryCopy : enRecoveryCopy;
  const missing = renderToStaticMarkup(<ResetPasswordForm {...navigation} link={null} reset={reset} onRequestNewLink={onRequestNewLink} />);
  expect(missing).toContain(copy.invalidLinkTitle);
  expect(missing).toContain('data-slot="alert" role="alert"');
  expect(missing).toContain(`class="ui-alert-description">${copy.invalidLink}</div>`);
  expect(missing.indexOf(copy.back)).toBeLessThan(missing.indexOf(copy.invalidLinkTitle));
  expect(missing).toContain(copy.requestNewLink);
  expect(missing).toContain(copy.back);
  expect(missing).not.toContain('<form');

  const valid = renderToStaticMarkup(<ResetPasswordForm {...navigation} link={link} reset={reset} onRequestNewLink={onRequestNewLink} />);
  expect(valid).toContain('class="auth-header"');
  expect(valid).toContain('class="auth-footer"');
  expect(valid).toContain(copy.back);
  expect(valid.match(/name="password(?:_confirmation)?"/g)).toEqual(['name="password"', 'name="password_confirmation"']);
  expect(valid.match(/type="password"/g)).toHaveLength(2);
  expect(valid.match(/data-slot="input-group"/g)).toHaveLength(2);
  expect(valid).not.toContain(link.email);
  expect(valid).not.toContain(link.token);

  const requestMarkup = renderToStaticMarkup(<RequestPasswordResetForm {...navigation} request={request} />);
  expect(requestMarkup).toContain(copy.back);
  expect(requestMarkup).toContain(copy.requestDescription);
  expect(requestMarkup).toContain(locale === 'id' ? 'Aplikasi' : 'Application');
  expect(requestMarkup).not.toContain('Laravel Admin Starter Kit');
  expect(requestMarkup.match(/type="(?:email|submit)"/g)).toEqual(['type="email"', 'type="submit"']);
  expect(request).not.toHaveBeenCalled();
  expect(reset).not.toHaveBeenCalled();
  expect(navigation.onBack).not.toHaveBeenCalled();
  expect(onRequestNewLink).not.toHaveBeenCalled();
});

test.each([
  [422, 'invalidLink'], [409, 'activeSession'], [404, 'unavailable'],
  [419, 'csrf'], [429, 'limited'], [undefined, 'failed'],
])('selects local reset error copy for status %s', (status, key) => {
  expect(recoveryError(status, 'reset')).toBe(key);
});

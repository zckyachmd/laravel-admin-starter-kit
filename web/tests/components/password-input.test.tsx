import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PasswordInput } from '@/components/password-input';

test('masks passwords and links a separate non-submit visibility button', () => {
  const markup = renderToStaticMarkup(<PasswordInput id="password" name="password" autoComplete="current-password"
    locale="id" aria-describedby="password-error" aria-invalid />);
  expect(markup).toContain('data-invalid="true"');
  expect(markup).toContain('type="password"');
  expect(markup).toContain('aria-describedby="password-error"');
  expect(markup).toMatch(/<button[^>]+type="button"[^>]+tabindex="-1"/i);
  expect(markup).toContain('aria-controls="password" aria-label="Tampilkan kata sandi"');
});


test.each(['disabled', 'readOnly'] as const)('keeps the visibility button disabled for a %s input', (attribute) => {
  const markup = renderToStaticMarkup(<PasswordInput locale="en" name="password" required {...{ [attribute]: true }} />);
  expect(markup).toMatch(new RegExp(`<input[^>]+\\b${attribute.toLowerCase()}=""[^>]+type="password"`, 'i'));
  expect(markup).toMatch(/<button[^>]+aria-label="Show password"[^>]+disabled=""/);
});

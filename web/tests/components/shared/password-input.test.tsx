import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PasswordInput } from '@/components/shared/password-input';

test('masks passwords and links a separate non-submit visibility button', () => {
  const markup = renderToStaticMarkup(<PasswordInput id="password" name="password" autoComplete="current-password"
    showLabel="Tampilkan kata sandi" hideLabel="Sembunyikan kata sandi" aria-describedby="password-error" aria-invalid />);
  expect(markup).toContain('data-slot="input-group" data-invalid="true"');
  expect(markup).toContain('type="password"');
  expect(markup).toContain('aria-describedby="password-error"');
  expect(markup).toContain('type="button"');
  expect(markup).toContain('aria-controls="password" aria-label="Tampilkan kata sandi"');
});

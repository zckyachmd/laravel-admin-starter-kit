import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AuthPage } from './auth-page';

test.each([
  ['en', 'Checking your session…'],
  ['id', 'Memeriksa sesi Anda…'],
] as const)('shows an accessible session check before rendering credentials in %s', (locale, message) => {
  const markup = renderToStaticMarkup(<AuthPage locale={locale} />);
  expect(markup).toContain(`lang="${locale}"`);
  expect(markup).toContain(`role="status">${message}</p>`);
  expect(markup).not.toContain('<form');
});

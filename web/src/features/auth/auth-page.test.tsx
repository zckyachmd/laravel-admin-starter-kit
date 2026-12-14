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

test.each([
  ['en', 'id', 'Bahasa Indonesia', 'Skip to content'],
  ['id', 'en', 'English', 'Lewati ke konten'],
] as const)('provides a keyboard entry and the other language in %s', (locale, targetLocale, language, skip) => {
  const markup = renderToStaticMarkup(<AuthPage locale={locale} />);
  expect(markup).toContain(`href="#admin-auth-content">${skip}</a>`);
  expect(markup).toContain('id="admin-auth-content" tabindex="-1"');
  expect(markup).toContain('aria-labelledby="admin-auth-title"');
  expect(markup).toContain(`href="/?lang=${targetLocale}" hrefLang="${targetLocale}" lang="${targetLocale}" aria-label="${language}"`);
  expect(markup).toContain('<footer class="admin-auth-footer">');
});

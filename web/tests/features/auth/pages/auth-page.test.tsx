import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AuthPage } from '@/features/auth/pages/auth-page';

test.each([
  ['en', 'Checking your session…'],
  ['id', 'Memeriksa sesi Anda…'],
] as const)('shows an accessible session check before rendering credentials in %s', (locale, message) => {
  const markup = renderToStaticMarkup(<AuthPage locale={locale} onChangeLocale={() => undefined} />);
  expect(markup).toContain(`lang="${locale}"`);
  expect(markup).toContain(`role="status">${message}</p>`);
  expect(markup).not.toContain('<form');
});

test.each([
  ['en', 'Language: English', 'Skip to content'],
  ['id', 'Bahasa: Bahasa Indonesia', 'Lewati ke konten'],
] as const)('provides a keyboard entry and the other language in %s', (locale, language, skip) => {
  const markup = renderToStaticMarkup(<AuthPage locale={locale} onChangeLocale={() => undefined} />);
  expect(markup).toContain(`href="#portal-auth-content">${skip}</a>`);
  expect(markup).toContain('id="portal-auth-content" tabindex="-1"');
  expect(markup).toContain('aria-labelledby="portal-auth-title"');
  expect(markup).toContain(`aria-label="${language}" aria-expanded="false"`);
  expect(markup).toContain('lang="en" class="portal-auth-language-option"');
  expect(markup).toContain('lang="id" class="portal-auth-language-option"');
  expect(markup).toContain('<footer class="portal-auth-footer">');
});

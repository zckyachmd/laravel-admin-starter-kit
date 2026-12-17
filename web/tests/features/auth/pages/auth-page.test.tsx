import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PortalRouterFixture } from '../../../support/portal-router-fixture';
import { AuthPage, AuthScreen, type AuthSession } from '@/features/auth/pages/auth-page';

test.each([
  ['en', 'Getting your workspace ready.'],
  ['id', 'Menyiapkan ruang kerja Anda.'],
] as const)('shows an accessible session check before rendering credentials in %s', (locale, message) => {
  const markup = renderToStaticMarkup(<AuthPage locale={locale} onChangeLocale={() => undefined} renderWorkspace={() => null} />);
  expect(markup).toContain(`lang="${locale}"`);
  expect(markup).toContain('role="status"');
  expect(markup).toContain(`${message}</p>`);
  expect(markup).toContain('class="sr-only" role="status"');
  expect(markup).not.toContain('<h1');
  expect(markup).not.toContain('<button');
  expect(markup).not.toContain('<form');
});

test.each([
  ['en', 'Language: English', 'Skip to content'],
  ['id', 'Bahasa: Bahasa Indonesia', 'Lewati ke konten'],
] as const)('provides a keyboard entry and the other language in %s', (locale, language, skip) => {
  const auth: AuthSession = {
    session: { status: 'signed-out' }, workspace: undefined, busy: false, coolingDown: false, passkeyPhase: undefined, checkedOffline: false, rechecking: false,
    isPending: () => false, submitSignIn: vi.fn(), submitPasskey: vi.fn(),
    submitAuthenticator: vi.fn(), submitSignOut: vi.fn(),
    retry: vi.fn(), clearAuthenticatorNotice: vi.fn(), leaveAuthenticator: vi.fn(),
  };
  const markup = renderToStaticMarkup(
    <PortalRouterFixture><AuthScreen auth={auth} locale={locale} onChangeLocale={() => undefined} renderWorkspace={() => null} /></PortalRouterFixture>,
  );
  expect(markup).toContain(`href="#auth-content">${skip}</a>`);
  expect(markup).toContain('id="auth-content" tabindex="-1"');
  expect(markup).toContain('aria-labelledby="auth-title"');
  expect(markup).toContain(`aria-label="${language}" aria-expanded="false"`);
  expect(markup).toContain('lang="en" class="auth-language-option"');
  expect(markup).toContain('lang="id" class="auth-language-option"');
  expect(markup).toContain('<footer class="auth-footer">');
});

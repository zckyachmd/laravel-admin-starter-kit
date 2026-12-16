import type { ReactNode } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthFooter } from './auth-footer';
import { AuthHeader } from './auth-header';

export function AuthLayout({ locale, onChangeLocale, busy, gate = false, registrationComplete = false, children }: {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  busy: boolean;
  gate?: boolean;
  registrationComplete?: boolean;
  children: ReactNode;
}) {
  const copy = authCopy[locale];

  return (
    <div className={gate ? 'auth auth--design auth--gate' : 'auth auth--design'}
      data-registration-complete={registrationComplete || undefined} lang={locale}>
      <a className="auth-skip" href="#auth-content">{copy.skip}</a>
      <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={busy} />
      <main className="auth-content" id="auth-content" tabIndex={-1}>
        <section className="auth-card" aria-labelledby="auth-title">
          {!gate && <div className="auth-intro" aria-hidden="true">
            <p className="auth-eyebrow">{copy.workspace}</p>
            <p className="auth-welcome">{copy.welcome}</p>
            <p className="auth-intro-note">{copy.introNote}</p>
            <svg className="auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>}
          <div className="auth-body">{children}</div>
        </section>
      </main>
      <AuthFooter locale={locale} />
    </div>
  );
}

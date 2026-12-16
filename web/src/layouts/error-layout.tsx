import type { ReactNode } from 'react';
import { AuthFooter } from '@/features/auth/components/auth-footer';
import { AuthHeader } from '@/features/auth/components/auth-header';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import './error-layout.css';

export function ErrorLayout({ locale, onChangeLocale, title, icon, children }: {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  title: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return <div className="error-layout" lang={locale}>
    <a className="auth-skip" href="#error-content">{authCopy[locale].skip}</a>
    <AuthHeader locale={locale} onChangeLocale={onChangeLocale} />
    <main className="error-layout-content" id="error-content" tabIndex={-1}>
      <section className="error-layout-card" aria-labelledby="error-title">
        {icon}
        <h1 id="error-title" className="ui-title">{title}</h1>
        {children}
      </section>
    </main>
    <AuthFooter locale={locale} />
  </div>;
}

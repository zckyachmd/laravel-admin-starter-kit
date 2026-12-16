import { useEffect, type ReactNode } from 'react';
import { FileXIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { AuthFooter } from '@/features/auth/components/auth-footer';
import { AuthHeader } from '@/features/auth/components/auth-header';
import type { Locale } from '@/locales';
import { publicAppName } from '@/lib/public-brand';
import { authCopy } from '@/locales/auth';
import { errorPagesCopy } from '@/locales/error-pages';
import './error-layout.css';

type ErrorPageKind = 'offline' | 'unavailable' | 'reload' | 'notFound' | 'disabled' | 'runtime';

function Illustration({ kind, locale }: { kind: ErrorPageKind; locale: Locale }) {
  const Symbol = kind === 'reload' ? RefreshCwIcon : kind === 'runtime' ? TriangleAlertIcon : FileXIcon;
  const copy = errorPagesCopy[locale];
  return <div className="error-layout-illustration" aria-hidden="true">
    {kind === 'offline' || kind === 'unavailable' ? <svg viewBox="0 0 380 180" fill="none">
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M103 85h58m58 0h58" strokeDasharray="4 5" />
        <circle cx="190" cy="85" r="21" className="error-layout-illustration-status" />
        <path d="m184 79 12 12m0-12-12 12" className="error-layout-illustration-cross" />
        <rect x="39" y="53" width="67" height="64" rx="15" className="error-layout-illustration-node" />
        <rect x="274" y="53" width="67" height="64" rx="15" className="error-layout-illustration-node" />
        <path d="M60 76h25v17H60zm-3 21h31m208-22h23v8h-23zm0 12h23v8h-23zm4-8h1m-1 12h1" />
      </g>
      <text x="72" y="139" textAnchor="middle">{copy.device}</text>
      <text x="308" y="139" textAnchor="middle">{copy.service}</text>
    </svg> : <span className="error-layout-illustration-symbol"><Symbol size={38} strokeWidth={1.5} /></span>}
  </div>;
}

export function ErrorLayout({ locale, onChangeLocale, kind, description, action }: {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  kind: ErrorPageKind;
  description?: string;
  action: ReactNode;
}) {
  const copy = errorPagesCopy[locale][kind];
  const title = copy.title + ' - ' + publicAppName(locale);
  useEffect(() => { document.title = title; }, [title]);

  return <div className="error-layout" lang={locale}>
    <a className="auth-skip" href="#error-content">{authCopy[locale].skip}</a>
    <AuthHeader locale={locale} onChangeLocale={onChangeLocale} />
    <main className="error-layout-content" id="error-content" tabIndex={-1}>
      <section className="error-layout-story" aria-labelledby="error-title">
        <span className="error-layout-status">{copy.status}</span>
        <h1 id="error-title">{copy.title}</h1>
        <p role="status">{description ?? copy.description}</p>
        {action}
      </section>
      <Illustration kind={kind} locale={locale} />
    </main>
    <AuthFooter locale={locale} />
  </div>;
}

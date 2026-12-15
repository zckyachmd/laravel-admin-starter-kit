import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { LoaderCircleIcon } from 'lucide-react';
import './access-loading-screen.css';

export function AccessLoadingScreen({ locale }: { locale: Locale }) {
  const copy = authCopy[locale];
  return (
    <main className="portal-access-loading" lang={locale} aria-labelledby="portal-access-loading-title">
      <div className="portal-access-loading-card">
        <div className="portal-access-loading-brand">
          <span className="portal-mark" aria-hidden="true">L</span>
          <span>Laravel Portal Starter Kit</span>
        </div>
        <h1 id="portal-access-loading-title">{copy.checkingTitle}</h1>
        <p role="status"><LoaderCircleIcon size={17} aria-hidden="true" />{copy.checking}</p>
      </div>
    </main>
  );
}

import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import './access-loading-screen.css';

export function AccessLoadingScreen({ locale }: { locale: Locale }) {
  const copy = authCopy[locale];
  return (
    <main className="portal-access-loading" lang={locale} aria-labelledby="portal-access-loading-title">
      <div className="portal-access-loading-content">
        <span className="portal-mark" aria-hidden="true">L</span>
        <p className="portal-access-loading-brand">Laravel Portal Starter Kit</p>
        <h1 id="portal-access-loading-title">{copy.checkingTitle}</h1>
        <p className="portal-access-loading-status" role="status">{copy.checking}</p>
        <span className="portal-access-loading-track" aria-hidden="true"><span /></span>
      </div>
    </main>
  );
}

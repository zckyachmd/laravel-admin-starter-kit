import type { Locale } from '@/locales';
import { startupCopy } from '@/locales/startup';
import './portal-loading-screen.css';

export function PortalLoadingScreen({ locale }: { locale: Locale }) {
  const copy = startupCopy[locale];
  return (
    <main className="portal-access-loading" lang={locale} aria-labelledby="portal-access-loading-title">
      <div className="portal-access-loading-content">
        <span className="portal-mark" aria-hidden="true">L</span>
        <p className="portal-access-loading-brand">Laravel Portal Starter Kit</p>
        <h1 id="portal-access-loading-title">{copy.loading}</h1>
        <p className="portal-access-loading-status" role="status">{copy.preparing}</p>
        <span className="portal-access-loading-track" aria-hidden="true"><span /></span>
      </div>
    </main>
  );
}

import type { Locale } from '@/locales';
import { startupCopy } from '@/locales/startup';
import './portal-loading-screen.css';

export function PortalLoadingScreen({ locale }: { locale: Locale }) {
  const copy = startupCopy[locale];
  return (
    <main className="portal-access-loading" lang={locale} aria-label={copy.loading}>
      <p className="sr-only" role="status">{copy.preparing}</p>
    </main>
  );
}

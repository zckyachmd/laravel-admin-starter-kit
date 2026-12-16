import { authCapabilities } from '@/lib/api/auth-capabilities';
import { LoaderCircleIcon, RefreshCwIcon, ServerIcon, WifiOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { connectivityCopy } from '@/locales/connectivity';
import { AuthHeader } from '@/features/auth/components/auth-header';

export function ConnectionStatusScreen({ locale, onChangeLocale, offline, reloadRequired = false, checkedOffline, checking, retry }: {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  offline: boolean;
  reloadRequired?: boolean;
  checkedOffline: boolean;
  checking: boolean;
  retry: () => void;
}) {
  const copy = connectivityCopy[locale].screen;
  const StatusIcon = offline ? WifiOffIcon : ServerIcon;
  const ActionIcon = checking ? LoaderCircleIcon : RefreshCwIcon;

  return <div className="auth auth--design auth--gate auth--connection" lang={locale}>
    <a className="auth-skip" href="#auth-content">{authCopy[locale].skip}</a>
    <AuthHeader locale={locale} onChangeLocale={onChangeLocale} />
    <main className="auth-content" id="auth-content" tabIndex={-1}>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-body">
          <span className="auth-status-icon" aria-hidden="true"><StatusIcon size={22} /></span>
          <h1 id="auth-title" className="ui-title">{reloadRequired ? copy.reloadTitle : offline ? copy.offlineTitle : copy.unavailableTitle}</h1>
          <p className="ui-muted" role="status">{reloadRequired ? copy.reloadDescription : offline ? (checkedOffline ? copy.stillOffline : copy.offlineDescription) : copy.unavailableDescription}</p>
          <Button className="auth-connection-action" variant={offline ? 'secondary' : 'default'} onClick={retry}
            aria-disabled={checking} aria-busy={checking}>
            <ActionIcon size={16} aria-hidden="true" className={checking ? 'motion-safe:animate-spin' : undefined} />
            <span>{reloadRequired ? copy.reload : checking ? copy.checking : offline ? copy.check : copy.retry}</span>
          </Button>
        </div>
      </section>
    </main>
    <footer className="auth-footer">© {new Date().getFullYear()} {authCapabilities().app_name}</footer>
  </div>;
}

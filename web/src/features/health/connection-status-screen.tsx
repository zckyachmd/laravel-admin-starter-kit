import { LoaderCircleIcon, RefreshCwIcon, ServerIcon, WifiOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { connectivityCopy } from '@/locales/connectivity';
import { ErrorLayout } from '@/layouts/error-layout';
import './connection-status-screen.css';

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

  return <ErrorLayout locale={locale} onChangeLocale={onChangeLocale}
    title={reloadRequired ? copy.reloadTitle : offline ? copy.offlineTitle : copy.unavailableTitle}
    icon={<span className="connection-status-icon" aria-hidden="true"><StatusIcon size={22} /></span>}>
    <p className="ui-muted" role="status">{reloadRequired ? copy.reloadDescription : offline ? (checkedOffline ? copy.stillOffline : copy.offlineDescription) : copy.unavailableDescription}</p>
    <Button className="connection-status-action" variant={offline ? 'secondary' : 'default'} onClick={retry}
      aria-disabled={checking} aria-busy={checking}>
      <ActionIcon size={16} aria-hidden="true" className={checking ? 'motion-safe:animate-spin' : undefined} />
      <span>{reloadRequired ? copy.reload : checking ? copy.checking : offline ? copy.check : copy.retry}</span>
    </Button>
  </ErrorLayout>;
}

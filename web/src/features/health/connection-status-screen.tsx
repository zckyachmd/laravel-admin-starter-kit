import { CircleCheckIcon, LoaderCircleIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { connectivityCopy } from '@/locales/connectivity';
import { ErrorLayout } from '@/layouts/error-layout';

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
  const kind = reloadRequired ? 'reload' : offline ? 'offline' : 'unavailable';
  const ActionIcon = checking ? LoaderCircleIcon : offline ? CircleCheckIcon : RefreshCwIcon;

  return <ErrorLayout locale={locale} onChangeLocale={onChangeLocale} kind={kind}
    description={kind === 'offline' && checkedOffline ? copy.stillOffline : undefined}
    action={<Button className="error-layout-action" onClick={retry}
      aria-disabled={checking} aria-busy={checking}>
      <ActionIcon size={16} aria-hidden="true" className={checking ? 'motion-safe:animate-spin' : undefined} />
      <span>{reloadRequired ? copy.reload : checking ? copy.checking : offline ? copy.check : copy.retry}</span>
    </Button>} />;
}

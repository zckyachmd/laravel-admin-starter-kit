import { WifiOffIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { ConnectivityStatus } from '@/features/health/use-portal-connectivity';
import type { Locale } from '@/locales';
import { connectivityCopy } from '@/locales/connectivity';
import './portal-connectivity.css';

export function PortalConnectivity({ locale, status, retry }: { locale: Locale; status: ConnectivityStatus; retry: () => void }) {
  const copy = connectivityCopy[locale];
  return <div role="status" aria-live="polite" aria-atomic="true">
    {status !== 'connected' && status !== 'checking' && <Alert role="none" variant="warning" className="portal-connectivity-banner">
      <WifiOffIcon size={18} aria-hidden="true" />
      <AlertDescription>{copy[status]}</AlertDescription>
      {status === 'unreachable' && <AlertAction>
        <Button variant="secondary" onClick={retry}>{copy.retry}</Button>
      </AlertAction>}
    </Alert>}
  </div>;
}

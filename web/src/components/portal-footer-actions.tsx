import type { Locale } from '@/locales';
import type { ConnectivityStatus } from '@/features/health/use-portal-connectivity';
import type { InboxRealtimeStatus } from '@/features/notifications/use-inbox-realtime';
import { connectivityCopy } from '@/locales/connectivity';
import { portalToolsCopy } from '@/locales/portal-tools';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import './portal-tools.css';

export function PortalFooterActions({ locale, status, realtime = 'not-expected' }: {
  locale: Locale;
  status: ConnectivityStatus;
  realtime?: InboxRealtimeStatus;
}) {
  const t = portalToolsCopy[locale];
  const version = import.meta.env.VITE_APP_VERSION || '—';
  const copy = connectivityCopy[locale];
  const expectsRealtime = realtime !== 'not-expected';
  const combined = status === 'unreachable' || (status === 'connected' && realtime === 'unavailable') ? 'degraded'
    : status === 'connected' && realtime === 'connecting' ? 'checking' : status;
  const summary = combined === 'degraded' ? expectsRealtime ? copy.services.degraded : copy.status[status] : copy.status[combined];
  const details = expectsRealtime
    ? ` · ${copy.services.app}: ${copy.status[status]} · ${copy.services.websocket}: ${copy.services.realtime[realtime]}` : '';
  const label = `${t.serviceStatus}: ${summary}${details}`;
  return <>
    <span className="portal-footer-version">V. {version}</span>
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="portal-service-status" role="status" data-service-status={combined}>
            <span className="portal-service-dot" aria-hidden="true" />
            <span className="sr-only">{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" sideOffset={7} collisionPadding={12}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  </>;
}

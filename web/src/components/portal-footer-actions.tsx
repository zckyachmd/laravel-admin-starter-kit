import type { Locale } from '@/locales';
import type { ConnectivityStatus } from '@/features/health/use-portal-connectivity';
import { connectivityCopy } from '@/locales/connectivity';
import { portalToolsCopy } from '@/locales/portal-tools';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import './portal-tools.css';

export function PortalFooterActions({ locale, status }: { locale: Locale; status: ConnectivityStatus }) {
  const t = portalToolsCopy[locale];
  const version = import.meta.env.VITE_APP_VERSION || '—';
  const label = `${t.serviceStatus}: ${connectivityCopy[locale].status[status]}`;
  return <>
    <span className="portal-footer-version">V. {version}</span>
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="portal-service-status" role="status" data-service-status={status}>
            <span className="portal-service-dot" aria-hidden="true" />
            <span className="sr-only">{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" sideOffset={7} collisionPadding={12}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  </>;
}

import { NavLink } from 'react-router';
import type { Locale } from '@/locales';
import type { ConnectivityStatus } from '@/features/health/use-portal-connectivity';
import { connectivityCopy } from '@/locales/connectivity';
import { portalToolsCopy } from '@/locales/portal-tools';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import './portal-tools.css';

export function PortalFooterActions({ locale, helpHref, statusHref, status }: { locale: Locale; helpHref: string; statusHref: string; status: ConnectivityStatus }) {
  const t = portalToolsCopy[locale];
  const raw = import.meta.env.VITE_APP_VERSION;
  const version = typeof raw === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,47}$/.test(raw) ? raw : '—';
  const label = `${t.serviceStatus}: ${connectivityCopy[locale].status[status]}`;
  return <>
    <NavLink to={helpHref} end className="portal-footer-link">{t.help}</NavLink>
    <span aria-hidden="true">·</span>
    <span className="portal-footer-version">V. {version}</span>
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <NavLink to={statusHref} end className="portal-footer-link portal-service-status"
            aria-label={label} data-service-status={status}>
            <span className="portal-service-dot" aria-hidden="true" />
          </NavLink>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
    <span className="sr-only" aria-live="polite">{label}</span>
  </>;
}

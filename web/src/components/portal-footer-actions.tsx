import { NavLink } from 'react-router';
import type { Locale } from '@/locales';
import type { ConnectivityStatus } from '@/features/health/use-portal-connectivity';
import { connectivityCopy } from '@/locales/connectivity';
import { portalToolsCopy } from '@/locales/portal-tools';
import './portal-tools.css';

export function PortalFooterActions({ locale, helpHref, statusHref, status }: { locale: Locale; helpHref: string; statusHref: string; status: ConnectivityStatus }) {
  const t = portalToolsCopy[locale];
  return <>
    <NavLink to={helpHref} end className="portal-footer-link">{t.help}</NavLink>
    <span aria-hidden="true">·</span>
    <NavLink to={statusHref} end className="portal-footer-link portal-service-status" data-service-status={status}>
      <span className="portal-service-dot" aria-hidden="true" />
      <span>{t.serviceStatus}: <span aria-live="polite">{connectivityCopy[locale].status[status]}</span></span>
    </NavLink>
  </>;
}

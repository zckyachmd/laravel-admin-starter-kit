import { NavLink } from 'react-router';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import './portal-tools.css';

export function PortalFooterActions({ locale, helpHref, statusHref }: { locale: Locale; helpHref: string; statusHref: string }) {
  const t = portalToolsCopy[locale];
  return <>
    <NavLink to={helpHref} end className="portal-footer-link">{t.help}</NavLink>
    <span aria-hidden="true">·</span>
    <NavLink to={statusHref} end className="portal-footer-link">{t.serviceStatus}</NavLink>
  </>;
}

import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import type { Locale } from '@/locales';
import { portalToolsCopy } from '@/locales/portal-tools';
import './portal-tools.css';

export function PortalFooterActions({ locale, helpHref, kiosk }: { locale: Locale; helpHref: string; kiosk?: ReactNode }) {
  const t = portalToolsCopy[locale];
  const raw = import.meta.env.VITE_APP_VERSION;
  const version = typeof raw === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,47}$/.test(raw) ? raw : undefined;
  return <>
    {kiosk}
    <NavLink to={helpHref} end className="portal-footer-help">{t.help}</NavLink>
    <span aria-hidden="true">·</span>
    <span className="portal-footer-version">{version ? `${t.version} ${version}` : t.noVersion}</span>
  </>;
}

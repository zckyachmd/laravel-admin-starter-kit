import type { Identity } from '../../auth';
import type { Locale } from '@/locales';
import { DashboardHero } from '../components/dashboard-hero';
import { DashboardHeading, DashboardOverview, type DashboardLinks } from '../components/dashboard-overview';
import '../dashboard.css';

export function DashboardPage({ identity, locale, timeZone, links }: {
  identity: Identity; locale: Locale; timeZone?: string; links?: DashboardLinks;
}) {
  return <div className="dashboard-page">
    <DashboardHeading locale={locale} />
    <DashboardHero name={identity.name} locale={locale} timeZone={timeZone} />
    <DashboardOverview locale={locale} links={links} />
  </div>;
}

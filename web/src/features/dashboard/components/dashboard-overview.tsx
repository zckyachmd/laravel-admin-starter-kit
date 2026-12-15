import { Link } from 'react-router';
import type { Locale } from '@/locales';

const copy = {
  id: {
    title: 'Dasbor', description: 'Ringkasan ruang kerja dan akun Anda.',
    shortcuts: 'Pintasan', shortcutsHint: 'Halaman yang tersedia untuk akun Anda.',
    account: 'Akun saya', accountHint: 'Profil dan akses masuk Anda.',
    users: 'Daftar pengguna', usersHint: 'Akun, status, dan akses pengguna',
    settings: 'Pengaturan Portal', settingsHint: 'Akses dan preferensi aplikasi',
    profile: 'Profil', profileHint: 'Informasi pribadi',
    security: 'Keamanan', securityHint: 'Metode masuk dan perangkat',
  },
  en: {
    title: 'Dashboard', description: 'An overview of your workspace and account.',
    shortcuts: 'Shortcuts', shortcutsHint: 'Pages available to your account.',
    account: 'My account', accountHint: 'Your profile and sign-in access.',
    users: 'User directory', usersHint: 'Accounts, status, and user access',
    settings: 'Portal settings', settingsHint: 'Application access and preferences',
    profile: 'Profile', profileHint: 'Personal information',
    security: 'Security', securityHint: 'Sign-in methods and devices',
  },
} as const;

export type DashboardLinks = { users?: string; settings?: string };
type Row = { icon: 'user' | 'settings' | 'security'; label: string; detail: string; href: string };

function RowContent({ icon, label, detail }: Row) {
  return (
    <>
      <span className="dashboard-overview-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          {icon === 'user' ? <><circle cx="12" cy="8" r="3" /><path d="M5 20a7 7 0 0 1 14 0" /></>
            : icon === 'security' ? <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Zm-3-10 2 2 4-4" />
            : <path d="M5 7h14M5 17h14M9 5v4m6 6v4" />}
        </svg>
      </span>
      <span><strong>{label}</strong><small>{detail}</small></span>
      <svg className="dashboard-overview-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </>
  );
}

function OverviewCard({ title, description, rows }: { title: string; description: string; rows: Row[] }) {
  return (
    <section className="dashboard-overview-card" aria-label={title}>
      <div className="dashboard-overview-heading">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <ul>
        {rows.map((row) => <li key={row.href}>
          {row.href.startsWith('#')
            ? <a className="dashboard-overview-link" href={row.href}><RowContent {...row} /></a>
            : <Link className="dashboard-overview-link" to={row.href}><RowContent {...row} /></Link>}
        </li>)}
      </ul>
    </section>
  );
}

export function DashboardHeading({ locale }: { locale: Locale }) {
  const text = copy[locale];
  return <header className="dashboard-page-heading">
    <h1>{text.title}</h1>
    <p>{text.description}</p>
  </header>;
}

export function DashboardOverview({ locale, links }: { locale: Locale; links?: DashboardLinks }) {
  const t = copy[locale];
  const rows: Row[] = [];
  if (links?.users) rows.push({ icon: 'user', label: t.users, detail: t.usersHint, href: links.users });
  if (links?.settings) rows.push({ icon: 'settings', label: t.settings, detail: t.settingsHint, href: links.settings });
  return (
    <div className="dashboard-overview">
      {rows.length > 0 && <OverviewCard title={t.shortcuts} description={t.shortcutsHint} rows={rows} />}
      <OverviewCard title={t.account} description={t.accountHint} rows={[
        { icon: 'user', label: t.profile, detail: t.profileHint, href: '#dashboard-profile' },
        { icon: 'security', label: t.security, detail: t.securityHint, href: '#dashboard-security' },
      ]} />
    </div>
  );
}

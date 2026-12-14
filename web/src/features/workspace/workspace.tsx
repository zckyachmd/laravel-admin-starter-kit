import type { Identity } from '../auth/auth-api';

const copy = {
  id: { workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.', session: 'Sesi aktif', sessionText: 'Anda masuk sebagai administrator.', account: 'Akun', email: 'Alamat email' },
  en: { workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.', session: 'Active session', sessionText: 'You are signed in as an administrator.', account: 'Account', email: 'Email address' },
};

export function Workspace({ identity, signOut, busy, locale, notice }: {
  identity: Identity; signOut: () => void; busy: boolean; locale: keyof typeof copy; notice?: string;
}) {
  const t = copy[locale];

  return (
    <div className="admin-workspace" lang={locale}>
      <aside className="admin-sidebar">
        <div className="admin-brand"><span aria-hidden="true" className="admin-mark">A</span><span>Laravel Admin</span></div>
        <nav aria-label={t.workspace}>
          <p className="admin-nav-heading">{t.workspace}</p>
          <a href={locale === 'id' ? '/dashboard?lang=id' : '/dashboard'} aria-current="page" className="admin-nav-item">
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
            {t.dashboard}
          </a>
        </nav>
        <div className="admin-sidebar-account"><span className="admin-avatar" aria-hidden="true">{identity.name.slice(0, 1).toUpperCase()}</span><div><strong>{identity.name}</strong><p>{identity.email}</p></div></div>
      </aside>
      <div className="admin-workspace-body">
        <header className="admin-topbar"><span><span className="admin-breadcrumb">{t.workspace} / </span>{t.dashboard}</span><button className="admin-secondary" type="button" disabled={busy} onClick={signOut}>{busy ? t.signingOut : t.signOut}</button></header>
        <main className="admin-content">
          <h1 className="admin-title">{t.welcome}, {identity.name}</h1>
          <p className="admin-muted">{t.description}</p>
          {notice && <p className="admin-error" role="alert">{notice}</p>}
          <section className="admin-panels" aria-label={t.workspace}>
            <div className="admin-panel"><h2>{t.session}</h2><p>{t.sessionText}</p></div>
            <div className="admin-panel"><h2>{t.account}</h2><p>{t.email}</p><strong>{identity.email}</strong></div>
          </section>
          <footer className="admin-footer">Laravel Admin Starter Kit</footer>
        </main>
      </div>
    </div>
  );
}

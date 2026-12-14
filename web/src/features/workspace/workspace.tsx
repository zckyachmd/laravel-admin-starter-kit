import { useRef, useState } from 'react';
import { PasswordPanel } from '../account/password-panel';
import { ProfilePanel } from '../account/profile-panel';
import { SessionsPanel } from '../account/sessions-panel';
import type { Identity } from '../auth/auth-api';

const copy = {
  id: { workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.' },
  en: { workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.' },
};

type Action = 'profile' | 'password' | 'logout' | 'revoke';

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, busy, locale, notice }: {
  identity: Identity; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; busy: boolean; locale: keyof typeof copy; notice?: string;
}) {
  const t = copy[locale];
  const [action, setAction] = useState<Action>();
  const pending = useRef(false);
  const controlsDisabled = busy || action !== undefined;

  async function runAction(action: Action, run: () => Promise<void>) {
    if (busy || pending.current) return;
    pending.current = true;
    setAction(action);
    try {
      await run();
    } finally {
      pending.current = false;
      setAction(undefined);
    }
  }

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
        <header className="admin-topbar"><span><span className="admin-breadcrumb">{t.workspace} / </span>{t.dashboard}</span><button className="admin-secondary" type="button" disabled={controlsDisabled} onClick={() => void runAction('logout', signOut)}>{busy ? t.signingOut : t.signOut}</button></header>
        <main className="admin-content">
          <h1 className="admin-title">{t.welcome}, {identity.name}</h1>
          <p className="admin-muted">{t.description}</p>
          {notice && <p className="admin-error" role="alert">{notice}</p>}
          <section className="admin-panels" aria-label={t.workspace}>
            <ProfilePanel identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
              controlsDisabled={controlsDisabled} saving={action === 'profile'} runSave={(save) => runAction('profile', save)} />
            <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
              controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
            <SessionsPanel locale={locale} expireSession={expireSession} controlsDisabled={controlsDisabled}
              revoking={action === 'revoke'} runRevoke={(revoke) => runAction('revoke', revoke)} />
          </section>
          <footer className="admin-footer">Laravel Admin Starter Kit</footer>
        </main>
      </div>
    </div>
  );
}

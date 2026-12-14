import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { PasswordPanel } from '../account/password-panel';
import { ProfilePanel } from '../account/profile-panel';
import { PreferencesPanel } from '../account/preferences-panel';
import { usePreferences } from '../account/use-preferences';
import { SessionsPanel } from '../account/sessions-panel';
import { UsersDirectory, usersTitle } from '../users/users-directory';
import type { Identity } from '../auth/auth-api';

const copy = {
  id: { workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.' },
  en: { workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.' },
};

type Action = 'profile' | 'password' | 'logout' | 'revoke' | 'preferences';

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, busy, locale: fallbackLocale, notice, page = 'dashboard' }: {
  identity: Identity; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; busy: boolean; locale: keyof typeof copy; notice?: string; page?: 'dashboard' | 'users';
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentLocation = useRef(location);
  useLayoutEffect(() => { currentLocation.current = location; }, [location]);
  const requestedLanguage = new URLSearchParams(location.search).get('lang');
  const override = requestedLanguage === 'id' || requestedLanguage === 'en' ? requestedLanguage : undefined;
  const preferences = usePreferences(expireSession);
  const locale = override ?? preferences.preferences?.locale ?? fallbackLocale;
  const t = copy[locale];
  const loading = !preferences.preferences && !preferences.loadError;

  function clearOverride() {
    const { pathname, search: currentSearch, hash, state } = currentLocation.current;
    const search = new URLSearchParams(currentSearch);
    if (search.get('lang') !== 'en' && search.get('lang') !== 'id') return;
    search.delete('lang');
    void navigate({ pathname, search: search.toString(), hash }, { replace: true, state });
  }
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

  const languageQuery = override ? `?lang=${override}` : '';
  const navItem = 'admin-nav-item [&:not([aria-current])]:border-transparent [&:not([aria-current])]:bg-transparent';
  const links = (
    <>
      <NavLink end to={'/dashboard' + languageQuery} className={navItem}>
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
        {t.dashboard}
      </NavLink>
      <NavLink end to={'/admin/users' + languageQuery} className={navItem}>
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 1 1 0 6m2 3a5 5 0 0 1 3 5v2"/></svg>
        {usersTitle[locale]}
      </NavLink>
    </>
  );

  return (
    <>
      {loading && <p className="admin-content" role="status" lang={locale}>
        {locale === 'id' ? 'Memuat preferensi…' : 'Loading preferences…'}
      </p>}
      <div className="admin-workspace" lang={locale} hidden={loading}>
        <aside className="admin-sidebar">
          <div className="admin-brand"><span aria-hidden="true" className="admin-mark">A</span><span>Laravel Admin</span></div>
          <nav aria-label={t.workspace}>
            <p className="admin-nav-heading">{t.workspace}</p>
            {links}
          </nav>
          <div className="admin-sidebar-account"><span className="admin-avatar" aria-hidden="true">{identity.name.slice(0, 1).toUpperCase()}</span><div><strong>{identity.name}</strong><p>{identity.email}</p></div></div>
        </aside>
        <div className="admin-workspace-body">
          <header className="admin-topbar"><span><span className="admin-breadcrumb">{t.workspace} / </span>{page === 'users' ? usersTitle[locale] : t.dashboard}</span><button className="admin-secondary" type="button" disabled={controlsDisabled} onClick={() => void runAction('logout', signOut)}>{busy ? t.signingOut : t.signOut}</button></header>
          <nav className="flex flex-wrap gap-1 px-4 pt-3 min-[721px]:hidden" aria-label={t.workspace}>{links}</nav>
          <main className="admin-content">
            {page === 'users' ? (
              <>
                <UsersDirectory locale={locale} expireSession={expireSession} />
                {notice && <p className="admin-error" role="alert">{notice}</p>}
              </>
            ) : (
              <>
                <h1 className="admin-title">{t.welcome}, {identity.name}</h1>
                <p className="admin-muted">{t.description}</p>
                {notice && <p className="admin-error" role="alert">{notice}</p>}
                <section className="admin-panels" aria-label={t.workspace}>
                  <ProfilePanel identity={identity} locale={locale} updateIdentity={updateIdentity} expireSession={expireSession}
                    controlsDisabled={controlsDisabled} saving={action === 'profile'} runSave={(save) => runAction('profile', save)} />
                  <PreferencesPanel state={preferences} locale={locale} override={override} clearOverride={clearOverride}
                    controlsDisabled={controlsDisabled} runSave={(save) => runAction('preferences', save)} />
                  <PasswordPanel locale={locale} passwordChanged={passwordChanged} expireSession={expireSession}
                    controlsDisabled={controlsDisabled} changing={action === 'password'} runSave={(save) => runAction('password', save)} />
                  <SessionsPanel locale={locale} expireSession={expireSession} controlsDisabled={controlsDisabled}
                    revoking={action === 'revoke'} runRevoke={(revoke) => runAction('revoke', revoke)} />
                </section>
              </>
            )}
            <footer className="admin-footer">Laravel Admin Starter Kit</footer>
          </main>
        </div>
      </div>
    </>
  );
}

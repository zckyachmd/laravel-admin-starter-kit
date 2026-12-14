import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { PasswordPanel } from '../account/password-panel';
import { ProfilePanel } from '../account/profile-panel';
import { PreferencesPanel } from '../account/preferences-panel';
import { usePreferences } from '../account/use-preferences';
import { SessionsPanel } from '../account/sessions-panel';
import { UsersDirectory, usersTitle } from '../users/users-directory';
import { Diagnostics, diagnosticsTitle } from '../diagnostics/diagnostics';
import { workspacePaths } from './paths';
import type { Identity } from '../auth/auth-api';

const copy = {
  id: { navigation: 'Navigasi utama', menu: 'Menu', administration: 'Administrasi', skip: 'Lewati ke konten', location: 'Lokasi halaman', workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.' },
  en: { navigation: 'Primary navigation', menu: 'Menu', administration: 'Administration', skip: 'Skip to content', location: 'Page location', workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.' },
};

type Action = 'profile' | 'password' | 'logout' | 'revoke' | 'preferences';

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, busy, locale: fallbackLocale, notice, page = 'dashboard' }: {
  identity: Identity; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; busy: boolean; locale: keyof typeof copy; notice?: string; page?: 'dashboard' | 'users' | 'diagnostics';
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
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const menuToggle = useRef<HTMLElement>(null);
  const content = useRef<HTMLElement>(null);
  const currentTitle = page === 'diagnostics' ? diagnosticsTitle[locale] : page === 'users' ? usersTitle[locale] : t.dashboard;

  function closeMobileMenu() {
    if (!mobileMenu.current?.open) return;
    mobileMenu.current.open = false;
    content.current?.focus();
  }

  const sections = [
    { label: t.workspace, items: [{
      name: t.dashboard,
      path: workspacePaths.dashboard,
      icon: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    }] },
    { label: t.administration, items: [{
      name: usersTitle[locale],
      path: workspacePaths.users,
      icon: <><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 1 1 0 6m2 3a5 5 0 0 1 3 5v2"/></>,
    }, {
      name: diagnosticsTitle[locale],
      path: workspacePaths.diagnostics,
      icon: <path d="M3 12h4l3-6 4 12 3-6h4" />,
    }] },
  ];

  function renderLinks(mobile = false) {
    return sections.map(({ label, items }) => (
      <section key={label} aria-label={label}>
        <p className="admin-nav-heading" aria-hidden="true">{label}</p>
        {items.map(({ name, path, icon }) => (
          <NavLink key={path} end to={path + languageQuery} className="admin-nav-item" onClick={mobile ? closeMobileMenu : undefined}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">{icon}</svg>
            {name}
          </NavLink>
        ))}
      </section>
    ));
  }

  return (
    <>
      {loading && <p className="admin-content" role="status" lang={locale}>
        {locale === 'id' ? 'Memuat preferensi…' : 'Loading preferences…'}
      </p>}
      <div className="admin-workspace" lang={locale} hidden={loading}>
        <a className="admin-workspace-skip" href="#admin-workspace-content">{t.skip}</a>
        <aside className="admin-sidebar">
          <div className="admin-brand"><span aria-hidden="true" className="admin-mark">A</span><span>Laravel Admin</span></div>
          <nav className="admin-nav-groups" aria-label={t.navigation}>{renderLinks()}</nav>
          <div className="admin-sidebar-account"><span className="admin-avatar" aria-hidden="true">{identity.name.slice(0, 1).toUpperCase()}</span><div><strong>{identity.name}</strong><p>{identity.email}</p></div></div>
        </aside>
        <div className="admin-workspace-body">
          <header className="admin-topbar">
            <nav className="admin-breadcrumb" aria-label={t.location}>
              <span>{page === 'dashboard' ? t.workspace : t.administration}</span>
              <span aria-hidden="true"> / </span>
              <span aria-current="page">{currentTitle}</span>
            </nav>
            <button className="admin-secondary" type="button" disabled={controlsDisabled} onClick={() => void runAction('logout', signOut)}>
              {busy ? t.signingOut : t.signOut}
            </button>
          </header>
          <details className="admin-mobile-menu" ref={mobileMenu} onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            menuToggle.current?.focus();
          }}>
            <summary className="admin-secondary admin-mobile-menu-toggle" ref={menuToggle}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
              {t.menu}
              <svg className="admin-mobile-menu-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </summary>
            <nav className="admin-nav-groups" aria-label={t.navigation}>{renderLinks(true)}</nav>
          </details>
          <main className="admin-content" id="admin-workspace-content" ref={content} tabIndex={-1}>
            {page === 'diagnostics' ? (
              <>
                <Diagnostics locale={locale} expireSession={expireSession} />
                {notice && <p className="admin-error" role="alert">{notice}</p>}
              </>
            ) : page === 'users' ? (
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

import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { usePreferences } from '../features/account';
import type { Identity } from '../features/auth';
import { DashboardPage, type DashboardAction } from '../features/dashboard';
import { Diagnostics, diagnosticsTitle } from '../features/diagnostics';
import { PortalSettingsPage, settingsTitle } from '../features/settings';
import { UsersDirectory, usersTitle } from '../features/users';
import { PortalLayout } from '../layouts/PortalLayout';
import { workspacePaths } from './portal-paths';

const copy = {
  id: { navigation: 'Navigasi utama', menu: 'Menu', administration: 'Administrasi', skip: 'Lewati ke konten', location: 'Lokasi halaman', workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.' },
  en: { navigation: 'Primary navigation', menu: 'Menu', administration: 'Administration', skip: 'Skip to content', location: 'Page location', workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.' },
};

type Action = DashboardAction | 'logout';

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, authenticatorEnabled, busy, locale: fallbackLocale, notice, page = 'dashboard' }: {
  identity: Identity; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; authenticatorEnabled?: () => void; busy: boolean; locale: keyof typeof copy; notice?: string; page?: 'dashboard' | 'users' | 'diagnostics' | 'settings';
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
  const currentTitle = page === 'settings' ? settingsTitle[locale] : page === 'diagnostics' ? diagnosticsTitle[locale] : page === 'users' ? usersTitle[locale] : t.dashboard;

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
    }, {
      name: settingsTitle[locale],
      path: workspacePaths.settings,
      icon: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--panel)"/><circle cx="15" cy="17" r="2" fill="var(--panel)"/></>,
    }] },
  ];

  return (
    <PortalLayout locale={locale} loading={loading} identity={identity} labels={t} sections={sections}
      languageQuery={languageQuery} sectionTitle={page === 'dashboard' ? t.workspace : t.administration}
      currentTitle={currentTitle} controlsDisabled={controlsDisabled} signingOut={busy}
      signOut={() => void runAction('logout', signOut)}>
      {page === 'settings' ? <PortalSettingsPage locale={locale} expireSession={expireSession} /> : page === 'diagnostics' ? (
        <>
          <Diagnostics locale={locale} expireSession={expireSession} />
          {notice && <p className="portal-error" role="alert">{notice}</p>}
        </>
      ) : page === 'users' ? (
        <>
          <UsersDirectory locale={locale} expireSession={expireSession} />
          {notice && <p className="portal-error" role="alert">{notice}</p>}
        </>
      ) : (
        <DashboardPage identity={identity} locale={locale} copy={t} notice={notice}
          preferences={preferences} override={override} clearOverride={clearOverride} action={action}
          controlsDisabled={controlsDisabled} runAction={runAction} updateIdentity={updateIdentity}
          expireSession={expireSession} passwordChanged={passwordChanged} authenticatorEnabled={authenticatorEnabled} />
      )}
    </PortalLayout>
  );
}

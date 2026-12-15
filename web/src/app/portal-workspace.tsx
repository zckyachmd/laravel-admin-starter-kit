import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { usePreferences } from '../features/account';
import type { Identity } from '../features/auth';
import { DashboardPage, type DashboardAction } from '../features/dashboard';
import { Diagnostics, diagnosticsTitle } from '../features/diagnostics';
import { PortalSettingsPage } from '../features/settings';
import { UsersDirectory, usersTitle } from '../features/users';
import { PortalLayout } from '../layouts/PortalLayout';
import { parseLocale, type Locale } from '@/locales';
import { settingsTitle } from '@/locales/settings';
import { authCopy } from '@/locales/auth';
import { workspaceCopy } from '@/locales/workspace';
import { HelpPage } from '@/features/help/help-page';
import { PortalCommand } from '@/components/portal-command';
import { PortalFooterActions } from '@/components/portal-footer-actions';
import { portalToolsCopy } from '@/locales/portal-tools';
import type { ThemeOrigin } from '@/lib/theme-transition';
import { workspacePaths } from './portal-paths';

type Action = DashboardAction | 'logout';

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, authenticatorEnabled, busy, locale: fallbackLocale, notice, page = 'dashboard' }: {
  identity: Identity; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; authenticatorEnabled?: () => void; busy: boolean; locale: Locale; notice?: keyof (typeof authCopy)['en']; page?: 'dashboard' | 'users' | 'diagnostics' | 'settings' | 'help';
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentLocation = useRef(location);
  useLayoutEffect(() => { currentLocation.current = location; }, [location]);
  const override = parseLocale(new URLSearchParams(location.search).get('lang'));
  const preferences = usePreferences(expireSession);
  const locale = override ?? preferences.preferences?.locale ?? fallbackLocale;
  const t = workspaceCopy[locale];
  const loading = !preferences.preferences && !preferences.loadError;

  function clearOverride() {
    const { pathname, search: currentSearch, hash, state } = currentLocation.current;
    const search = new URLSearchParams(currentSearch);
    if (!parseLocale(search.get('lang'))) return;
    search.delete('lang');
    void navigate({ pathname, search: search.toString(), hash }, { replace: true, state });
  }
  const [action, setAction] = useState<Action>();
  const [preferenceError, setPreferenceError] = useState(false);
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

  function changePreference(value: Locale | 'light' | 'dark', origin?: ThemeOrigin) {
    if (!preferences.preferences) return;
    const next = { ...preferences.preferences };
    if (value === 'light' || value === 'dark') next.theme = value;
    else next.locale = value;
    void runAction('preferences', async () => {
      setPreferenceError(false);
      try {
        if (await preferences.save(next, origin) && !origin) clearOverride();
      } catch {
        setPreferenceError(true);
      }
    });
  }

  const languageQuery = override ? `?lang=${override}` : '';
  const currentTitle = page === 'help' ? portalToolsCopy[locale].help : page === 'settings' ? settingsTitle[locale] : page === 'diagnostics' ? diagnosticsTitle[locale] : page === 'users' ? usersTitle[locale] : t.dashboard;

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
      signOut={() => void runAction('logout', signOut)} theme={preferences.preferences?.theme}
      changeLocale={preferences.preferences ? changePreference : undefined}
      changeTheme={preferences.preferences ? (origin) => {
        const theme = preferences.preferences?.theme;
        const isDark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
        changePreference(isDark ? 'light' : 'dark', origin);
      } : undefined} preferencesDisabled={controlsDisabled}>
      {preferenceError && <p className="portal-error" role="alert">{t.preferenceError}</p>}
      {notice && <p className="portal-error" role="alert">{authCopy[locale][notice]}</p>}
      {page === 'help' ? <HelpPage locale={locale} links={[
        workspacePaths.dashboard, workspacePaths.dashboard + '#account-security', workspacePaths.users, workspacePaths.settings,
      ].map((link) => {
        const [path, hash] = link.split('#');
        return path + languageQuery + (hash ? `#${hash}` : '');
      })} /> : page === 'settings' ? <PortalSettingsPage locale={locale} expireSession={expireSession} /> : page === 'diagnostics' ? (
        <Diagnostics locale={locale} expireSession={expireSession} />
      ) : page === 'users' ? (
        <UsersDirectory locale={locale} expireSession={expireSession} />
      ) : (
        <DashboardPage identity={identity} locale={locale} copy={t}
          preferences={preferences} override={override} clearOverride={clearOverride} action={action}
          controlsDisabled={controlsDisabled} runAction={runAction} updateIdentity={updateIdentity}
          expireSession={expireSession} passwordChanged={passwordChanged} authenticatorEnabled={authenticatorEnabled} />
      )}
    </PortalLayout>
  );
}

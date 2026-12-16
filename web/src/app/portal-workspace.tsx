import { Component, lazy, Suspense, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ActivityIcon, CircleHelpIcon, MonitorIcon, ShieldCheckIcon, UserRoundIcon, UsersIcon } from 'lucide-react';
import type { Preferences } from '@/features/account/api/preferences-api';
import { usePreferences } from '@/features/account/hooks/use-preferences';
import type { Identity } from '../features/auth';
import { DashboardPage } from '../features/dashboard';
import type { AccountAction } from '@/features/account/pages/account-page';
import { Diagnostics, diagnosticsTitle } from '../features/diagnostics';

import { usersTitle } from '@/locales/users';
import { PortalLayout, PortalNavIcon, type PortalNavigationSection } from '../layouts/PortalLayout';
import { parseLocale, type Locale } from '@/locales';
import { settingsTitle } from '@/locales/settings';
import { authCopy } from '@/locales/auth';
import { workspaceCopy } from '@/locales/workspace';
import { HelpPage } from '@/features/help/help-page';
import { PortalCommand } from '@/components/portal-command';
import type { PortalCommandSection } from '@/components/portal-command-matches';
import { PortalFooterActions } from '@/components/portal-footer-actions';
import { PortalConnectivity } from '@/components/portal-connectivity';
import { usePortalConnectivity } from '@/features/health/use-portal-connectivity';
import { usePortalKiosk } from '@/components/portal-kiosk';
import { portalHref } from '@/layouts/portal-navigation';
import { portalToolsCopy } from '@/locales/portal-tools';
import type { ThemeOrigin } from '@/lib/theme-transition';
import { workspacePaths } from './portal-paths';
import type { NotificationPage } from '@/features/notifications/notifications-api';
import type { WebPushConfiguration } from '@/features/notifications/web-push-controls';
import { useNotificationInbox } from '@/features/notifications/use-notification-inbox';
import { PortalNotifications } from '@/features/notifications/portal-notifications';
import { startupCopy } from '@/locales/startup';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useWorkspaceTitle } from './route-chrome';
import { ModuleVisit, type ActivityModule } from '@/features/activity/module-visit';
import { TeamSwitcher } from '@/features/teams/components/team-switcher';
import { activityCopy } from '@/locales/activity';
import { listenForClientErrors, reportRuntimeError } from '@/lib/api/client-telemetry';

const ActivityPage = lazy(() => import('@/features/activity/activity-page').then((module) => ({ default: module.ActivityPage })));
const AccountPage = lazy(() => import('@/features/account/pages/account-page').then((module) => ({ default: module.AccountPage })));
const TeamDirectory = lazy(() => import('@/features/teams/components/team-directory').then((module) => ({ default: module.TeamDirectory })));
const UsersDirectory = lazy(() => import('@/features/users/pages/users-directory').then((module) => ({ default: module.UsersDirectory })));
const InstanceSettingsPage = lazy(() => import('@/features/settings/pages/instance-settings').then((module) => ({ default: module.InstanceSettingsPage })));

type WorkspacePage = ActivityModule | 'activity';

class PortalPageBoundary extends Component<{ locale: Locale; offline: boolean; module: WorkspacePage; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    reportRuntimeError(this.props.module, 'render_error', error);
  }

  render() {
    const { locale, offline, children } = this.props;
    if (!this.state.failed) return children;
    const copy = startupCopy[locale];
    return <Alert variant="warning">
      <AlertDescription>{copy.pageLoadFailed}</AlertDescription>
      {!offline && <AlertAction><Button variant="secondary" onClick={() => window.location.reload()}>{copy.retry}</Button></AlertAction>}
    </Alert>;
  }
}

function PortalSectionFocus({ hash, pathname }: { hash: string; pathname: string }) {
  useEffect(() => {
    const id = hash.slice(1);
    if (!/^(account-(profile|appearance|security)|users-(roles|access-requests))$/.test(id)) return;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(id);
      element?.focus({ preventScroll: true });
      element?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, pathname]);
  return null;
}

type Action = AccountAction | 'logout';

export function Workspace({ identity, initialPreferences, signOut, updateIdentity, expireSession, passwordChanged, authenticatorEnabled, busy, locale: fallbackLocale, notice, page = 'dashboard' }: {
  identity: Identity; initialPreferences?: Preferences; signOut: () => Promise<void>; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; authenticatorEnabled?: () => void; busy: boolean; locale: Locale; notice?: keyof (typeof authCopy)['en']; page?: WorkspacePage;
}) {
  useLayoutEffect(() => listenForClientErrors(page, identity.id), [identity.id, page]);
  const teamReadOnly = identity.active_team_read_only === true;
  const inboxScope = JSON.stringify([identity.id, identity.active_team_id ?? identity.active_team_name, teamReadOnly]);
  const [inbox, setInbox] = useState<{ scope: string; feed: NotificationPage }>();
  const updateInbox = useCallback((update: (current: NotificationPage | undefined) => NotificationPage | undefined) => {
    setInbox((current) => {
      const feed = update(current?.scope === inboxScope ? current.feed : undefined);
      return feed ? { scope: inboxScope, feed } : undefined;
    });
  }, [inboxScope]);
  const [devicePush, setDevicePush] = useState<{ scope: string; configuration: WebPushConfiguration }>();
  const setWebPushConfiguration = useCallback((configuration: WebPushConfiguration | undefined) => {
    setDevicePush(configuration ? { scope: inboxScope, configuration } : undefined);
  }, [inboxScope]);
  const location = useLocation();
  const navigate = useNavigate();
  const currentLocation = useRef(location);
  useLayoutEffect(() => { currentLocation.current = location; }, [location]);
  const override = parseLocale(new URLSearchParams(location.search).get('lang'));
  const preferences = usePreferences(expireSession, initialPreferences);
  const connectivity = usePortalConnectivity();
  const locale = override ?? preferences.preferences?.locale ?? fallbackLocale;
  const t = workspaceCopy[locale];
  const tools = portalToolsCopy[locale];
  const loading = !preferences.preferences && !preferences.loadError;
  const inboxState = useNotificationInbox({ identityId: identity.id, teamId: identity.active_team_id ?? undefined, enabled: !loading && !busy && !teamReadOnly, updateFeed: updateInbox, setWebPushConfiguration });
  const notificationFeed = inbox?.scope === inboxScope ? inbox.feed : undefined;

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
  const kiosk = usePortalKiosk(locale, loading || controlsDisabled);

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

  function changeWorkspaceTheme(theme: 'light' | 'dark', origin: ThemeOrigin) {
    setPreferenceError(false);
    preferences.selectTheme(theme, origin, () => setPreferenceError(true));
  }

  const languageQuery = override ? `?lang=${override}` : '';
  const currentTitle = page === 'activity' ? activityCopy[locale].title : page === 'account' ? tools.account : page === 'help' ? tools.help : page === 'settings' ? settingsTitle[locale] : page === 'diagnostics' ? diagnosticsTitle[locale] : page === 'users' ? usersTitle[locale] : t.dashboard;
  useWorkspaceTitle(currentTitle);

  const sections: PortalNavigationSection[] = [
    { label: t.workspace, items: [{
      name: t.dashboard,
      path: workspacePaths.dashboard,
      icon: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    }] },
    { label: t.administration, items: [{
      name: tools.usersGroup,
      children: [
        { name: usersTitle[locale], path: workspacePaths.users, icon: <UsersIcon aria-hidden="true" size={17} /> },
        ...(teamReadOnly ? [] : [{ name: tools.roles, path: workspacePaths.users + '#users-roles', icon: <ShieldCheckIcon aria-hidden="true" size={17} /> }]),
      ],
      path: workspacePaths.users,
      icon: <><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 1 1 0 6m2 3a5 5 0 0 1 3 5v2"/></>,
    }, ...(teamReadOnly ? [] : [{
      name: activityCopy[locale].title,
      path: workspacePaths.activity,
      icon: <ActivityIcon aria-hidden="true" size={17} />,
    }]), {
      name: diagnosticsTitle[locale],
      path: workspacePaths.diagnostics,
      icon: <path d="M3 12h4l3-6 4 12 3-6h4" />,
    }, {
      name: settingsTitle[locale],
      path: workspacePaths.settings,
      icon: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--panel)"/><circle cx="15" cy="17" r="2" fill="var(--panel)"/></>,
    }] },
  ];

  const appearanceItem = { name: tools.appearance, path: workspacePaths.account + '#account-appearance', icon: <MonitorIcon aria-hidden="true" /> };
  const helpItem = { name: tools.help, path: workspacePaths.help, icon: <CircleHelpIcon aria-hidden="true" size={17} /> };
  const accountLinks = [
    { name: tools.profile, path: workspacePaths.account + '#account-profile', icon: <UserRoundIcon aria-hidden="true" /> },
    { name: tools.security, path: workspacePaths.account + '#account-security', icon: <ShieldCheckIcon aria-hidden="true" /> },
  ];
  const accountItems = [...accountLinks, helpItem];
  const commandSections = [
    ...sections.map(({ label, items }) => ({ label, items: items.flatMap<PortalCommandSection['items'][number]>(({ name, path, children, icon }) => children
      ? children.map((item) => ({ ...item, group: name }))
      : [{ name, path, icon: <PortalNavIcon>{icon}</PortalNavIcon> }]) })),
    { label: locale === 'id' ? 'Akun' : 'Account', items: [...accountLinks, appearanceItem] },
    { label: t.workspace, items: [helpItem] },
  ];

  const teamName = identity.active_team_name?.trim();
  const teamInitials = teamName?.split(/\s+/, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase(locale);
  const teamLabel = `${t.activeTeam}: ${teamName}`;
  const team = identity.teams
    ? <TeamSwitcher key={identity.id} identity={identity} locale={locale} disabled={controlsDisabled || connectivity.status === 'offline'}
        updateIdentity={updateIdentity} expireSession={expireSession} />
    : teamName && <div className="portal-active-team" role="group" aria-label={teamLabel} title={teamLabel}>
    <span className="portal-team-mark" aria-hidden="true">{teamInitials}</span>
    <span className="portal-nav-name">{teamName}</span>
  </div>;

  return (
    <PortalLayout locale={locale} loading={loading} identity={identity} labels={t} sections={sections}
      languageQuery={languageQuery} sectionTitle={page === 'dashboard' || page === 'help' || page === 'account' ? t.workspace : t.administration}
      accountItems={accountItems}
      teamSwitcher={team} mobileTeamSwitcher={team}
      command={(mobile) => <PortalCommand locale={locale} sections={commandSections} languageQuery={languageQuery} mobile={mobile} />}
      unreadNotifications={busy ? undefined : notificationFeed?.meta.unread_count} onNotificationsOpen={inboxState.opened}
      notifications={teamReadOnly ? undefined : (close) => <PortalNotifications key={inboxScope} feed={notificationFeed} inbox={inboxState} webPushConfiguration={devicePush?.scope === inboxScope ? devicePush.configuration : undefined}
        setWebPushConfiguration={setWebPushConfiguration} locale={locale} reviewHref={workspacePaths.users + languageQuery + '#users-access-requests'} onNavigate={close} />}
      alerts={<>
        <PortalConnectivity locale={locale} {...connectivity} />
        {preferences.loadError && page !== 'account' && <Alert variant="warning">
          <AlertDescription>{startupCopy[locale].preferencesUnavailable}</AlertDescription>
          <AlertAction><Button variant="ghost" onClick={preferences.retry}>{startupCopy[locale].retry}</Button></AlertAction>
        </Alert>}
        {preferenceError && <Alert variant="destructive"><AlertDescription>{t.preferenceError}</AlertDescription></Alert>}
        {notice && <Alert variant="destructive"><AlertDescription>{authCopy[locale][notice]}</AlertDescription></Alert>}
      </>}
      footerActions={<PortalFooterActions locale={locale} status={connectivity.status} />}
      currentTitle={currentTitle} controlsDisabled={controlsDisabled} signingOut={busy}
      signOut={() => void runAction('logout', signOut)} theme={preferences.theme}
      changeTheme={preferences.preferences ? (origin) => {
        const theme = preferences.theme;
        const isDark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
        changeWorkspaceTheme(isDark ? 'light' : 'dark', origin);
      } : undefined} preferencesDisabled={controlsDisabled || preferences.themeAnimating}>
      {kiosk}
      <PortalPageBoundary key={page} module={page} locale={locale} offline={connectivity.status === 'offline'}>
        <Suspense fallback={<p className="portal-page-loading" role="status">{startupCopy[locale].loadingPage}</p>}>
          <PortalSectionFocus hash={location.hash} pathname={location.pathname} />
          {!teamReadOnly && page !== 'activity' && <ModuleVisit actor={identity.id} teamId={identity.active_team_id ?? undefined} module={page} ready={!busy && connectivity.status === 'connected'} />}
          {page === 'activity' ? (teamReadOnly ? <p className="ui-muted">{locale === 'id' ? 'Aktivitas tidak tersedia dalam akses hanya baca.' : 'Activity is unavailable in read-only access.'}</p> : <ActivityPage key={identity.active_team_id ?? "instance"} teamId={identity.active_team_id ?? undefined} locale={locale} expireSession={expireSession} />) : page === 'help' ? <HelpPage locale={locale} links={[
            workspacePaths.dashboard, workspacePaths.account + '#account-security', workspacePaths.users, workspacePaths.settings,
          ].map((link) => portalHref(link, languageQuery))} /> : page === 'settings' ? <InstanceSettingsPage locale={locale} expireSession={expireSession} /> : page === 'diagnostics' ? (
            <Diagnostics locale={locale} expireSession={expireSession} />
          ) : page === 'users' ? (
            (identity.active_team_id ? <TeamDirectory key={`${identity.active_team_id}:${teamReadOnly}`} teamId={identity.active_team_id} readOnly={teamReadOnly}
              teamName={identity.active_team_name} locale={locale} expireSession={expireSession} />
              : <UsersDirectory locale={locale} expireSession={expireSession} />)
          ) : page === 'account' ? (
            <AccountPage identity={identity} locale={locale} copy={t}
              preferences={preferences} override={override} clearOverride={clearOverride} action={action}
              controlsDisabled={controlsDisabled || preferences.themeSaving || preferences.themeAnimating} runAction={runAction} updateIdentity={updateIdentity}
              expireSession={expireSession} passwordChanged={passwordChanged} authenticatorEnabled={authenticatorEnabled} />
          ) : (
            <DashboardPage identity={identity} locale={locale}
              links={{ users: workspacePaths.users + languageQuery, settings: workspacePaths.settings + languageQuery,
                profile: portalHref(workspacePaths.account + '#account-profile', languageQuery),
                security: portalHref(workspacePaths.account + '#account-security', languageQuery) }} />
          )}
        </Suspense>
      </PortalPageBoundary>
    </PortalLayout>
  );
}

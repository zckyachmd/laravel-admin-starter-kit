import { AppLoadingScreen } from '@/components/app-loading-screen';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { useRealtimeTransport, type RealtimeTransport } from '@/lib/realtime/use-realtime';
import { usePresenceLease } from '@/features/auth/hooks/use-presence-lease';
import { useSessionRealtime } from '@/features/auth/hooks/use-session-realtime';
import { Component, Suspense, type ReactNode, useCallback, useEffect, useMemo, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useBlocker, useMatches } from '@tanstack/react-router';
import { usePortalLocation, usePortalNavigate } from '@/lib/portal-routing';
import { WorkspaceOutlet } from './workspace-context';
import type { Preferences } from '@/features/account/api/preferences-api';
import { useAccountAvatar } from '@/features/account/hooks/use-account-avatar';
import { usePreferences } from '@/features/account/hooks/use-preferences';
import type { Identity, IdentityPatch } from '../features/auth';
import type { AccountAction } from '@/features/account/pages/account-page';

import { type MobileTeamPicker, PortalLayout } from '../layouts/portal-layout';
import { parseLocale, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { workspaceCopy } from '@/locales/workspace';
import { CommandPalette } from '@/components/command-palette';
import { FooterActions } from '@/layouts/footer-actions';
import { useConnectivityToast } from '@/features/health/use-connectivity-toast';
import { pauseWorkspaceWrites } from '@/lib/api/session-write-gate';
import { useConnectivity } from '@/features/health/use-connectivity';
import { usePortalKiosk } from '@/layouts/kiosk';
import type { ThemeOrigin } from '@/lib/theme-transition';
import { workspacePaths } from './portal-paths';
import { useNotificationInbox } from '@/features/notifications/use-notification-inbox';
import { DisplayTimeZone, resolveDisplayTimeZone } from '@/lib/display-time-zone';
import { useForegroundNotificationToasts } from '@/features/notifications/use-foreground-notification-toasts';
import { InAppInvitationDialog } from '@/features/invitations/components/in-app-invitation-dialog';
import { invitedTeamNotice, NotificationDetail, type InboxNotification } from '@/features/notifications/notification-detail';
import { NotificationMenu } from '@/features/notifications/notification-menu';
import { startupCopy } from '@/locales/startup';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { WorkspaceRoutePending, useWorkspacePresentation } from './route-chrome';
import { ModuleVisit } from '@/features/activity/module-visit';
import { TeamSwitcher } from '@/features/teams/components/team-switcher';
import { teamWorkspaceHref } from '@/features/teams/lib/team-workspace-links';
import { listenForClientErrors, reportRuntimeError } from '@/lib/api/client-telemetry';

import { workspaceNavigation } from './workspace-navigation';
import { workspaceVisibility } from './workspace-access';
import type { WorkspaceRouteHandle } from './workspace-routes';

class PortalPageBoundary extends Component<{ locale: Locale; offline: boolean; module: Parameters<typeof reportRuntimeError>[0]; children: ReactNode }, { failed: boolean }> {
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

function PortalSectionFocus({ id, pathname }: { id?: string; pathname: string }) {
  useEffect(() => {
    if (!id) return;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(id);
      element?.focus({ preventScroll: true });
      element?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [id, pathname]);
  return null;
}

type Action = AccountAction | 'logout';

export type WorkspaceOutletContext = Pick<WorkspaceProps, 'identity' | 'locale' | 'updateIdentity' | 'expireSession' | 'passwordChanged' | 'authenticatorEnabled'> & {
  preferences: ReturnType<typeof usePreferences>;
  override?: Locale;
  clearOverride: () => void;
  action?: Action;
  controlsDisabled: boolean;
  runAction: (action: AccountAction, run: () => Promise<void>) => Promise<void>;
  languageQuery: string;
  adminLinks: { users?: string; settings?: string };
  avatar?: string;
  avatarChanged: (hasAvatar: boolean) => void;
  directoryPresenceTransport?: RealtimeTransport;
};

type WorkspaceProps = {
  identity: Identity; initialPreferences?: Preferences; signOut: () => Promise<void>; updateIdentity: (patch: IdentityPatch) => void;
  expireSession: () => void; recheckSession?: () => void; passwordChanged: () => void; authenticatorEnabled?: () => void; busy: boolean; sessionPaused?: boolean; locale: Locale; notice?: keyof (typeof authCopy)['en'];
};

export function Workspace(props: WorkspaceProps) {
  const route = useMatches({ select: (matches) => matches.at(-1)?.staticData.workspace });
  if (!route) throw new Error('Workspace page is missing route metadata.');
  return <WorkspaceFrame {...props} route={route} />;
}

function WorkspaceFrame({ route, identity, initialPreferences, signOut, updateIdentity, expireSession, recheckSession, passwordChanged, authenticatorEnabled, busy, sessionPaused = false, locale: fallbackLocale, notice }: WorkspaceProps & { route: WorkspaceRouteHandle }) {
  const page = route.module;
  const telemetryPage = page === 'auditTrail' ? 'audit'
    : page === 'accessRequests' || page === 'roles' || page === 'teams' ? 'users' : page;
  useLayoutEffect(() => listenForClientErrors(telemetryPage, identity.id), [identity.id, telemetryPage]);
  const teamReadOnly = identity.active_team_read_only === true;
  const location = usePortalLocation();
  const navigate = usePortalNavigate();
  const currentLocation = useRef(location);
  useLayoutEffect(() => { currentLocation.current = location; }, [location]);
  const override = parseLocale(new URLSearchParams(location.search).get('lang'));
  const preferences = usePreferences(identity.id, expireSession, initialPreferences, recheckSession);
  const clearOverride = useCallback(() => {
    const { pathname, search: currentSearch, hash, state } = currentLocation.current;
    const search = new URLSearchParams(currentSearch);
    if (!parseLocale(search.get('lang'))) return;
    search.delete('lang');
    void navigate({ pathname, search: search.toString(), hash }, { replace: true, state });
  }, [navigate]);
  const savedLocale = preferences.preferences?.locale;
  const previousSavedLocale = useRef(savedLocale);
  useLayoutEffect(() => {
    const previous = previousSavedLocale.current;
    previousSavedLocale.current = savedLocale;
    if (!previous || !savedLocale || previous === savedLocale) return;
    clearOverride();
  }, [clearOverride, savedLocale]);
  const { avatar, refresh: refreshAvatar } = useAccountAvatar(identity.id, identity.has_avatar === true);
  function avatarChanged(hasAvatar: boolean) {
    updateIdentity({ has_avatar: hasAvatar });
    if (hasAvatar) refreshAvatar();
  }
  const preferredZone = preferences.preferences?.timezone;
  const timeZone = useMemo(() => resolveDisplayTimeZone(preferredZone), [preferredZone]);
  const connectivity = useConnectivity();
  const resolvedLocale = override ?? savedLocale ?? (preferences.loadError ? fallbackLocale : undefined);
  const locale = resolvedLocale ?? fallbackLocale;
  const serviceStatus = connectivity.status === 'connected' && sessionPaused ? 'unreachable' : connectivity.status;
  function retryConnection() {
    connectivity.retry();
    if (sessionPaused) recheckSession?.();
  }
  useConnectivityToast(resolvedLocale, serviceStatus, retryConnection);
  const connectionPaused = sessionPaused || connectivity.status === 'offline';
  useBlocker({
    shouldBlockFn: ({ current, next }) => connectionPaused && current.pathname !== next.pathname,
    enableBeforeUnload: false,
  });
  useLayoutEffect(() => {
    pauseWorkspaceWrites(connectionPaused);
    return () => pauseWorkspaceWrites(false);
  }, [connectionPaused]);
  const t = workspaceCopy[locale];
  const loading = !preferences.preferences && !preferences.loadError;
  const routeLoading = route.pending?.(location.hash);
  const transport = useRealtimeTransport(authCapabilities().realtime, identity.id);
  const sessionRealtime = useSessionRealtime(transport, identity.realtime_session_channel, expireSession, recheckSession);
  const inbox = useNotificationInbox({
    identityId: identity.id, teamId: identity.active_team_id ?? undefined, teamName: identity.active_team_name,
    readOnly: teamReadOnly, enabled: !loading && !busy && !teamReadOnly,
    transport,
  });
  const realtimeStatuses = [sessionRealtime.status, inbox.realtimeStatus];
  const realtime = realtimeStatuses.includes('unavailable') ? 'unavailable'
    : realtimeStatuses.includes('connecting') ? 'connecting'
      : realtimeStatuses.includes('connected') ? 'connected' : 'not-expected';
  const languageQuery = override ? `?lang=${override}` : '';
  const recoveryHref = workspacePaths.account + languageQuery + '#account-security';
  const notificationReviewHref = workspacePaths.accessRequests + languageQuery;
  const usersExportHref = workspaceVisibility(identity).users ? workspacePaths.users + languageQuery : undefined;
  const [notificationDetail, setNotificationDetail] = useState<{ scope: string; item: InboxNotification }>();
  const activeDetail = notificationDetail?.scope === inbox.scope && inbox.error !== 'forbidden' && !teamReadOnly ? notificationDetail.item : undefined;
  const openNotification = useCallback((item: InboxNotification) => setNotificationDetail({ scope: inbox.scope, item }), [inbox.scope]);
  const invitationAccepted = useRef(false);
  useLayoutEffect(() => {
    invitationAccepted.current = false;
    setNotificationDetail(undefined);
  }, [inbox.scope, inbox.feedVersion]);
  const focusBell = () => document.querySelector('.portal-notification-trigger')?.closest('button')?.focus({ preventScroll: true });
  const closeNotification = () => {
    setNotificationDetail(undefined);
    if (invitationAccepted.current) { invitationAccepted.current = false; recheckSession?.(); }
  };
  useForegroundNotificationToasts(inbox, locale, notificationReviewHref, identity.active_team_id ?? undefined, usersExportHref, recoveryHref, openNotification);

  const [action, setAction] = useState<Action>();
  const [preferenceError, setPreferenceError] = useState(false);
  const pending = useRef(false);
  const controlsDisabled = busy || action !== undefined || connectionPaused;
  const directoryPresenceTransport = authCapabilities().directory_presence === true ? transport : undefined;
  usePresenceLease(identity.id, !!directoryPresenceTransport && !loading && !busy && action !== 'logout'
    && !connectionPaused && connectivity.status === 'connected', expireSession);
  const kiosk = usePortalKiosk(locale, loading || controlsDisabled);

  async function runAction(action: Action, run: () => Promise<void>) {
    if (busy || connectionPaused || pending.current) return;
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

  const currentTitle = route.title(locale);
  const routeUnavailable = !workspaceVisibility(identity)[page];
  const anchor = routeUnavailable ? undefined : route.anchor?.(location.hash, locale);
  const { sections, accountItems, commandSections, sectionFor, adminLinks } = workspaceNavigation(locale, identity);
  const routePath = workspacePaths[page];
  // The route-backed Users drawer does not replace the directory scroll surface.
  const contentScrollKey = page === 'users' ? routePath : undefined;
  const group = sectionFor(routePath);
  const anchorTitle = anchor?.title;
  const breadcrumbParents = page === 'dashboard' ? [] : [
    { label: t.dashboard, path: workspacePaths.dashboard },
    ...(group ? [{ label: group }] : []),
    ...(anchorTitle ? [{ label: currentTitle, path: routePath }] : []),
  ];
  useWorkspacePresentation(currentTitle, resolvedLocale);

  const teamName = identity.active_team_name?.trim();
  const teamInitials = teamName?.split(/\s+/, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase(locale);
  const teamLabel = `${t.activeTeam}: ${teamName}`;
  const team = (mobile?: MobileTeamPicker) => identity.teams && (teamName || identity.can_use_instance || identity.teams.length > 0)
    ? <TeamSwitcher key={identity.id} identity={identity} locale={locale} disabled={controlsDisabled || connectivity.status === 'offline'}
        updateIdentity={(patch) => {
          updateIdentity(patch);
          if (page === 'teams' && identity.can_use_instance !== true && patch.active_team_id) {
            void navigate(teamWorkspaceHref(patch.active_team_id, 'members', override ?? null));
          }
        }} expireSession={expireSession} mobile={mobile} />
    : teamName && <div className="portal-active-team" role="group" aria-label={teamLabel} title={teamLabel}>
    <span className="portal-team-mark" aria-hidden="true">{teamInitials}</span>
    <span className="portal-nav-name">{teamName}</span>
  </div>;

  if (!resolvedLocale) return <AppLoadingScreen locale={fallbackLocale} />;

  return (
    <DisplayTimeZone value={timeZone}><PortalLayout avatar={avatar} locale={locale} loading={loading && page !== 'account'} identity={identity} labels={t} sections={sections}
      languageQuery={languageQuery} breadcrumbParents={breadcrumbParents}
      accountItems={accountItems}
      teamSwitcher={team}
      command={(mobile) => <CommandPalette locale={locale} sections={commandSections} languageQuery={languageQuery} mobile={mobile} />}
      unreadNotifications={busy ? undefined : inbox.feed?.meta.unread_count} notificationScope={inbox.scope} onNotificationsOpen={inbox.opened}
      notifications={teamReadOnly ? undefined : (close) => <NotificationMenu key={inbox.scope} accountId={identity.id} inbox={inbox} webPushEnabled={preferences.preferences?.web_push_enabled ?? true} locale={locale} reviewHref={notificationReviewHref} exportHref={usersExportHref} recoveryHref={recoveryHref} onNavigate={close} openDetail={openNotification} />}
      alerts={<>
        {preferences.loadError && page !== 'account' && <Alert variant="warning">
          <AlertDescription>{startupCopy[locale].preferencesUnavailable}</AlertDescription>
          <AlertAction><Button variant="ghost" onClick={preferences.retry}>{startupCopy[locale].retry}</Button></AlertAction>
        </Alert>}
        {preferenceError && <Alert variant="destructive"><AlertDescription>{t.preferenceError}</AlertDescription></Alert>}
        {notice && <Alert variant="destructive"><AlertDescription>{authCopy[locale][notice]}</AlertDescription></Alert>}
      </>}
      footerActions={<FooterActions locale={locale} status={serviceStatus} realtime={realtime} version={authCapabilities().app_version} />}
      currentTitle={anchorTitle ?? currentTitle} contentScrollKey={contentScrollKey} controlsDisabled={controlsDisabled} signingOut={busy}
      signOut={() => void runAction('logout', signOut)} theme={preferences.theme}
      changeTheme={preferences.preferences ? (origin) => {
        const theme = preferences.theme;
        const isDark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
        changeWorkspaceTheme(isDark ? 'light' : 'dark', origin);
      } : undefined} preferencesDisabled={controlsDisabled || preferences.themeSaving || preferences.themeAnimating || preferences.coolingDown}>
      {kiosk}
      {activeDetail && (invitedTeamNotice(activeDetail)
        ? <InAppInvitationDialog key={inbox.scope + ':' + activeDetail.id} id={activeDetail.id} accountId={identity.id}
            locale={locale} close={closeNotification} restoreFocus={focusBell} expireSession={expireSession}
            onDecision={(status) => { invitationAccepted.current = status === 'accepted'; }} />
        : <NotificationDetail key={inbox.scope + ':' + activeDetail.id} item={activeDetail} locale={locale} close={closeNotification} restoreFocus={focusBell} />)}
      <PortalPageBoundary key={page} module={telemetryPage} locale={locale} offline={connectivity.status === 'offline'}>
        {routeUnavailable ? <><h1 className="ui-title">{currentTitle}</h1>
          <Alert className="mt-4" variant="warning"><AlertDescription>{authCopy[locale].forbidden}</AlertDescription></Alert></>
          : loading && routeLoading ? <WorkspaceRoutePending label={startupCopy[locale].loadingPage}>{routeLoading}</WorkspaceRoutePending>
          : <Suspense fallback={<WorkspaceRoutePending label={startupCopy[locale].loadingPage}>{routeLoading}</WorkspaceRoutePending>}>
          <PortalSectionFocus id={anchor?.id} pathname={location.pathname} />
          {!teamReadOnly && route.visit && <ModuleVisit actor={identity.id} teamId={identity.active_team_id ?? undefined} visit={route.visit} ready={!busy && !connectionPaused && connectivity.status === 'connected'} />}
          <WorkspaceOutlet value={{ identity, locale, preferences, override, clearOverride, action, controlsDisabled, runAction,
            updateIdentity, expireSession, passwordChanged, authenticatorEnabled, languageQuery, adminLinks, avatar, avatarChanged, directoryPresenceTransport }}>
            <Outlet />
          </WorkspaceOutlet>
        </Suspense>}
      </PortalPageBoundary>
    </PortalLayout></DisplayTimeZone>
  );
}

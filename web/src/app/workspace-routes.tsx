import type { Identity } from '@/features/auth';
import { accountSectionFromHash, accountSectionHash, accountSectionId } from '@/features/account/account-sections';
import { AccountPageSkeleton } from '@/features/account/components/account-page-skeleton';
import { accountLayoutCopy } from '@/locales/account';
import type { ReactNode } from 'react';
import { lazy } from 'react';
import { createRoute, Outlet, type AnyRoute } from '@tanstack/react-router';
import { useWorkspaceOutlet } from './workspace-context';
import { DashboardPage } from '@/features/dashboard';
import { Diagnostics, diagnosticsTitle } from '@/features/diagnostics';
import { HelpPage } from '@/features/help/help-page';
import type { ActivityModule, ActivityVisit } from '@/features/activity/module-visit';
import { activityCopy } from '@/locales/activity';
import { auditTrailCopy } from '@/locales/audit-trail';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { settingsTitle } from '@/locales/settings';
import { usersTitle } from '@/locales/users';
import { workspaceCopy } from '@/locales/workspace';
import type { Locale } from '@/locales';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import { portalHref } from '@/layouts/portal-navigation';
import { workspacePaths } from './portal-paths';

const ActivityPage = lazy(() => import('@/features/activity/activity-page').then((module) => ({ default: module.ActivityPage })));
const AuditTrailPage = lazy(() => import('@/features/audit-trail/audit-trail-page').then((module) => ({ default: module.AuditTrailPage })));
const AccountPage = lazy(() => import('@/features/account/pages/account-page').then((module) => ({ default: module.AccountPage })));
const AccessCatalog = lazy(() => import('@/features/users/components/access-catalog').then((module) => ({ default: module.AccessCatalog })));
const InstanceRoleAssignments = lazy(() => import('@/features/users/components/instance-role-assignments').then((module) => ({ default: module.InstanceRoleAssignments })));
const RoleManagement = lazy(() => import('@/features/users/components/role-management').then((module) => ({ default: module.RoleManagement })));
const AccessRequestMonitor = lazy(() => import('@/features/access-requests/components/access-request-monitor').then((module) => ({ default: module.AccessRequestMonitor })));
const TeamDirectory = lazy(() => import('@/features/teams/pages/team-directory').then((module) => ({ default: module.TeamDirectory })));
const UsersQueryScope = lazy(() => import('@/features/users/users-query-scope').then((module) => ({ default: module.UsersQueryScope })));
// Keep the drawer shell with the directory bundle; its data remains lazy and permission-bound.
const loadUsersFeature = () => import('@/features/users');
const UsersDirectory = lazy(() => loadUsersFeature().then((module) => ({ default: module.UsersDirectory })));
const UserDetail = lazy(() => loadUsersFeature().then((module) => ({ default: module.UserDetail })));
const InstanceSettingsPage = lazy(() => import('@/features/settings/pages/instance-settings').then((module) => ({ default: module.InstanceSettingsPage })));

function DashboardRoute() {
  const { identity, locale, languageQuery, adminLinks } = useWorkspaceOutlet();
  return <DashboardPage identity={identity} locale={locale} timeZone={useDisplayTimeZone()} links={{
    users: adminLinks.users && portalHref(adminLinks.users, languageQuery),
    settings: adminLinks.settings && portalHref(adminLinks.settings, languageQuery),
    profile: portalHref(workspacePaths.account + accountSectionHash('profile'), languageQuery),
    security: portalHref(workspacePaths.account + accountSectionHash('security'), languageQuery),
  }} />;
}

function AccountRoute() {
  const { identity, locale, preferences, override, clearOverride, action, controlsDisabled, runAction,
    updateIdentity, expireSession, passwordChanged, authenticatorEnabled, avatar, avatarChanged } = useWorkspaceOutlet();
  return <AccountPage avatar={avatar} avatarChanged={avatarChanged} identity={identity} locale={locale} copy={workspaceCopy[locale]}
    preferences={preferences} override={override} clearOverride={clearOverride} action={action}
    controlsDisabled={controlsDisabled || preferences.themeSaving || preferences.themeAnimating}
    runAction={runAction} updateIdentity={updateIdentity} expireSession={expireSession}
    passwordChanged={passwordChanged} authenticatorEnabled={authenticatorEnabled} />;
}

type NavigationIdentity = Pick<Identity, 'navigation' | 'active_team_id' | 'active_team_read_only' | 'teams'>;
export function workspaceAccess(identity: NavigationIdentity) {
  const view = identity.navigation;
  const teamActive = identity.active_team_id != null;
  const observer = identity.active_team_read_only === true;
  return {
    users: !teamActive && !observer && view?.users === true,
    roles: !observer && view?.roles === true,
    teams: (teamActive && view?.users === true) || (!teamActive && !!identity.teams?.length),
    accessRequests: !observer && view?.access_requests === true,
  };
}
const accessTitles = {
  en: { roles: 'Roles', teams: 'Teams', accessRequests: 'Access requests', selectTeam: 'Use the workspace switcher to choose a team.' },
  id: { roles: 'Peran', teams: 'Tim', accessRequests: 'Permintaan akses', selectTeam: 'Gunakan pengalih ruang kerja untuk memilih tim.' },
} satisfies Record<Locale, Record<string, string>>;

function UsersQueryRoute() {
  const context = useWorkspaceOutlet();
  const identity = context.identity;
  // This feature is instance-only; a team switch or revoked navigation cannot render its cache.
  if (!workspaceAccess(identity).users) return null;
  const membership = identity.teams?.map(({ id, read_only }) => [id, read_only === true] as const)
    .sort(([left], [right]) => left - right);
  const scope = JSON.stringify([identity.id, workspaceAccess(identity).roles, membership]);
  return <UsersQueryScope key={scope}><Outlet /></UsersQueryScope>;
}

function UserDetailRoute() {
  const { identity, locale, expireSession, directoryPresenceTransport } = useWorkspaceOutlet();
  return <UserDetail presenceTransport={directoryPresenceTransport} accountId={identity.id} locale={locale} expireSession={expireSession} canManageRoles={workspaceAccess(identity).roles} />;
}

function UsersRoute() {
  const { identity, locale, expireSession, directoryPresenceTransport } = useWorkspaceOutlet();
  return <UsersDirectory presenceTransport={directoryPresenceTransport} accountId={identity.id} locale={locale} expireSession={expireSession} canManageRoles={workspaceAccess(identity).roles} />;
}

function TeamsRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const teamId = identity.active_team_id;
  const readOnly = identity.active_team_read_only === true;
  return teamId
    ? <TeamDirectory key={`${identity.id}:${teamId}:${readOnly}`} accountId={identity.id} teamId={teamId} readOnly={readOnly}
        teamName={identity.active_team_name} locale={locale} expireSession={expireSession} />
    : <><h1 className="ui-title">{accessTitles[locale].teams}</h1><section className="ui-panel mt-4 grid w-fit gap-3">
      <p>{accessTitles[locale].selectTeam}</p>
    </section></>;
}

function RolesRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const teamId = identity.active_team_id ?? undefined;
  return <><h1 className="ui-title">{accessTitles[locale].roles}</h1>
    {teamId === undefined ? <><AccessCatalog key={identity.id} accountId={identity.id} locale={locale} expireSession={expireSession} initiallyOpen />
      {identity.navigation?.users === true && <InstanceRoleAssignments key={identity.id} accountId={identity.id} locale={locale} expireSession={expireSession} />}</>
      : <RoleManagement key={`${identity.id}:${teamId}`} accountId={identity.id} teamId={teamId} locale={locale} expireSession={expireSession} />}</>;
}

function AccessRequestsRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const teamId = identity.active_team_id ?? undefined;
  return <><h1 className="ui-title">{accessTitles[locale].accessRequests}</h1>
    <AccessRequestMonitor key={teamId ?? 'instance'} accountId={identity.id} teamId={teamId} locale={locale} expireSession={expireSession} /></>;
}

function ActivityRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  if (identity.active_team_read_only === true) {
    return <p className="ui-muted">{locale === 'id' ? 'Aktivitas tidak tersedia dalam akses hanya baca.' : 'Activity is unavailable in read-only access.'}</p>;
  }
  return <ActivityPage accountId={identity.id} teamId={identity.active_team_id ?? undefined}
    locale={locale} expireSession={expireSession} />;
}

function AuditTrailRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  return <AuditTrailPage accountId={identity.id} teamId={identity.active_team_id ?? undefined} readOnly={identity.active_team_read_only === true}
    locale={locale} expireSession={expireSession} />;
}

function HelpRoute() {
  const { locale, languageQuery, adminLinks } = useWorkspaceOutlet();
  const links = [workspacePaths.dashboard, workspacePaths.account + accountSectionHash('security'), adminLinks.users, adminLinks.settings];
  return <HelpPage locale={locale} links={links.map((link) => link ? portalHref(link, languageQuery) : undefined)} />;
}

function SettingsRoute() {
  const { locale, expireSession } = useWorkspaceOutlet();
  return <InstanceSettingsPage locale={locale} expireSession={expireSession} />;
}

function DiagnosticsRoute() {
  const { locale, expireSession } = useWorkspaceOutlet();
  return <Diagnostics locale={locale} expireSession={expireSession} />;
}

export type WorkspaceRouteHandle = {
  module: ActivityModule | 'activity' | 'auditTrail' | 'roles' | 'teams' | 'accessRequests';
  title: (locale: Locale) => string;
  gate?: keyof NonNullable<Identity['navigation']>;
  available?: (identity: NavigationIdentity) => boolean;
  anchor?: (hash: string, locale: Locale) => { id: string; title?: string } | undefined;
  pending?: (hash: string) => ReactNode;
  visit?: ActivityVisit;
};

export const workspacePages = {
  dashboard: { title: (locale) => workspaceCopy[locale].dashboard, Component: DashboardRoute, visit: { module: 'dashboard', scope: 'active-team' } },
  users: { available: (identity) => workspaceAccess(identity).users, title: (locale) => usersTitle[locale], Component: UsersRoute, visit: { module: 'users', scope: 'active-team' } },
  roles: { available: (identity) => workspaceAccess(identity).roles, title: (locale) => accessTitles[locale].roles, Component: RolesRoute },
  teams: { available: (identity) => workspaceAccess(identity).teams, title: (locale) => accessTitles[locale].teams, Component: TeamsRoute },
  accessRequests: { available: (identity) => workspaceAccess(identity).accessRequests, title: (locale) => accessTitles[locale].accessRequests, Component: AccessRequestsRoute },
  activity: { gate: 'activity', title: (locale) => activityCopy[locale].title, Component: ActivityRoute },
  auditTrail: { gate: 'audit_trail', title: (locale) => auditTrailCopy[locale].title, Component: AuditTrailRoute },
  diagnostics: { gate: 'diagnostics', title: (locale) => diagnosticsTitle[locale], Component: DiagnosticsRoute, visit: { module: 'diagnostics', scope: 'instance' } },
  settings: { gate: 'settings', title: (locale) => settingsTitle[locale], Component: SettingsRoute, visit: { module: 'settings', scope: 'instance' } },
  account: { title: (locale) => workspaceToolsCopy[locale].account, Component: AccountRoute, visit: { module: 'account', scope: 'instance' },
    anchor: (hash, locale) => {
      const section = accountSectionFromHash(hash);
      return section ? { id: accountSectionId(section), title: accountLayoutCopy[locale][section] } : undefined;
    },
    pending: (hash) => <AccountPageSkeleton hash={hash} />,
  },
  help: { title: (locale) => workspaceToolsCopy[locale].help, Component: HelpRoute, visit: { module: 'help', scope: 'instance' } },
} satisfies {
  [Module in WorkspaceRouteHandle['module']]: Omit<WorkspaceRouteHandle, 'module' | 'visit'> & { Component: () => ReactNode }
    & (Module extends ActivityModule ? { visit: ActivityVisit & { module: Module } } : { visit?: never });
};

export function createWorkspaceRoutes(parent: AnyRoute) {
  const usersScope = createRoute({ getParentRoute: () => parent, id: 'users-query', component: UsersQueryRoute });
  const { Component: UsersPage, ...usersMetadata } = workspacePages.users;
  const users = { module: 'users', ...usersMetadata } satisfies WorkspaceRouteHandle;

  return [
    ...(Object.keys(workspacePages) as (keyof typeof workspacePages)[]).filter((module) => module !== 'users').map((module) => {
      const { Component, ...metadata } = workspacePages[module];
      return createRoute({ getParentRoute: () => parent, path: workspacePaths[module], component: Component,
        staticData: { portal: { module, ...metadata } satisfies WorkspaceRouteHandle } });
    }),
    usersScope.addChildren([
      createRoute({ getParentRoute: () => usersScope, path: workspacePaths.users, component: UsersPage, staticData: { portal: users } }),
      createRoute({ getParentRoute: () => usersScope, path: workspacePaths.users + '/$userId', component: UserDetailRoute,
        staticData: { portal: { ...users, title: (locale: Locale) => locale === 'id' ? 'Detail pengguna' : 'User details' } } }),
    ]),
  ];
}

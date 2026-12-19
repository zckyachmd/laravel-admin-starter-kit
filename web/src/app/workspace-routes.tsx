import { accountSectionFromHash, accountSectionHash, accountSectionId } from '@/features/account/account-sections';
import { AccountPageSkeleton } from '@/features/account/components/account-page-skeleton';
import { accountLayoutCopy } from '@/locales/account';
import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect, useEffectEvent, useState } from 'react';
import { Outlet, useMatch } from '@tanstack/react-router';
import { directoryReturnSearch } from '@/features/users/lib/user-detail-links';
import { PortalLink, PortalRedirect, usePortalNavigate, usePortalSearchParams } from '@/lib/portal-routing';
import { useWorkspaceOutlet } from './workspace-context';
import { DashboardPage } from '@/features/dashboard';
import { Diagnostics, diagnosticsTitle } from '@/features/diagnostics';
import { HelpPage } from '@/features/help/help-page';
import type { ActivityModule, ActivityVisit } from '@/features/activity/module-visit';
import { activityCopy } from '@/locales/activity';
import { auditTrailCopy } from '@/locales/audit-trail';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { settingsTitle } from '@/locales/settings';
import { roleManagementCopy, usersTitle } from '@/locales/users';
import { workspaceCopy } from '@/locales/workspace';
import type { Locale } from '@/locales';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import { portalHref } from '@/layouts/portal-navigation';
import { workspacePaths } from './portal-paths';
import { PageHeading } from '@/components/page-heading';
import { SelectField } from '@/components/ui/select-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ApiHttpError } from '@/lib/api/errors';
import { teamDirectoryCopy, teamIndexCopy } from '@/locales/teams';
import { TeamDetailHeader, TeamSectionHeading } from '@/features/teams/components/team-detail-header';
import { teamWorkspaceHref, type TeamDestination } from '@/features/teams/lib/team-workspace-links';
import { readTeamWorkspaceNavigation, type ScopedTeamNavigation } from '@/features/teams/api/team-workspace-navigation-api';
import { workspaceVisibility, type WorkspaceModule } from './workspace-access';

const TeamInvitationsPage = lazy(() => import('@/features/teams/pages/team-invitations').then((module) => ({ default: module.TeamInvitationsPage })));
const ActivityPage = lazy(() => import('@/features/activity/activity-page').then((module) => ({ default: module.ActivityPage })));
const AuditTrailPage = lazy(() => import('@/features/audit-trail/audit-trail-page').then((module) => ({ default: module.AuditTrailPage })));
const AccountPage = lazy(() => import('@/features/account/pages/account-page').then((module) => ({ default: module.AccountPage })));
const InstanceRoleAssignments = lazy(() => import('@/features/users/components/instance-role-assignments').then((module) => ({ default: module.InstanceRoleAssignments })));
const RoleManagement = lazy(() => import('@/features/users/components/role-management').then((module) => ({ default: module.RoleManagement })));
const RoleEditorPage = lazy(() => import('@/features/users/components/role-management').then((module) => ({ default: module.RoleEditorPage })));
const AccessRequestMonitor = lazy(() => import('@/features/access-requests/components/access-request-monitor').then((module) => ({ default: module.AccessRequestMonitor })));
const TeamIndex = lazy(() => import('@/features/teams/pages/team-index').then((module) => ({ default: module.TeamIndex })));
const TeamAccessRequests = lazy(() => import('@/features/access-requests/components/team-access-requests').then((module) => ({ default: module.TeamAccessRequests })));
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

const accessTitles = {
  en: { roles: 'Roles', teams: 'Teams', accessRequests: 'Access requests' },
  id: { roles: 'Peran', teams: 'Tim', accessRequests: 'Permintaan akses' },
} satisfies Record<Locale, Record<string, string>>;

export function UsersQueryRoute() {
  const { identity, locale, expireSession, directoryPresenceTransport } = useWorkspaceOutlet();
  const detailMatch = useMatch({ from: '/_workspace/_users/users_/$userId', shouldThrow: false });
  const [search] = usePortalSearchParams();
  // This feature is instance-only; a team switch or revoked navigation cannot render its cache.
  const visibility = workspaceVisibility(identity);
  if (!visibility.users) return null;
  const membership = identity.teams?.map(({ id, read_only }) => [id, read_only === true] as const)
    .sort(([left], [right]) => left.localeCompare(right));
  const scope = JSON.stringify([identity.id, visibility.roles, membership]);
  const backgroundSearch = detailMatch ? directoryReturnSearch(search.get('from') ?? '', search.get('lang')) : undefined;
  // The list is the persistent backdrop. Only the drawer outlet changes on detail navigation.
  return <UsersQueryScope key={scope}>
    <UsersDirectory accountId={identity.id} locale={locale} expireSession={expireSession}
      canManageRoles={visibility.roles} canOpenTeams={visibility.teams} presenceTransport={directoryPresenceTransport}
      backgroundSearch={backgroundSearch} drawer={<Suspense fallback={null}><Outlet /></Suspense>} />
  </UsersQueryScope>;
}

export function UserDetailRoute({ id }: { id: string }) {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const visibility = workspaceVisibility(identity);
  return <UserDetail id={id} accountId={identity.id} locale={locale} expireSession={expireSession} canManageRoles={visibility.roles} canOpenTeams={visibility.teams} />;
}

// The shared Users route owns the directory; the index contributes only route metadata.
function UsersRoute() { return null; }

function TeamsRoute() {
  const { identity, locale, expireSession, controlsDisabled, updateIdentity } = useWorkspaceOutlet();
  const [search] = usePortalSearchParams();
  if (identity.can_use_instance === true && Array.isArray(identity.teams)) {
    return <TeamIndex key={identity.id} {...{ identity, locale, expireSession, controlsDisabled, updateIdentity }} />;
  }
  const choices = identity.teams?.filter((choice) => choice.read_only !== true) ?? [];
  const selected = choices.find((choice) => choice.id === identity.active_team_id)
    ?? (choices.length === 1 ? choices[0] : undefined);
  return selected ? <PortalRedirect replace to={{ pathname: teamWorkspaceHref(selected.id, 'members', null), search: search.toString() }} />
    : <ScopedTeamUnavailable locale={locale} />;
}

export function ScopedTeamRoute({ teamId, destination }: { teamId: string; destination: TeamDestination }) {
  const { identity, locale, expireSession, directoryPresenceTransport } = useWorkspaceOutlet();
  const choice = identity.teams?.find((item) => item.id === teamId);
  const active = identity.active_team_id === teamId;
  const name = choice?.name ?? (active ? identity.active_team_name ?? undefined : undefined);
  const readOnly = choice?.read_only === true || (active && identity.active_team_read_only === true);
  const authorizedRoster = Boolean(choice || active);
  if (!authorizedRoster) return <ScopedTeamUnavailable locale={locale} />;
  const key = `${identity.id}:${teamId}:${readOnly}`;
  return <ScopedTeamWorkspace key={key} {...{ teamId, destination, locale, expireSession, readOnly }} teamName={name} canReturnToIndex={identity.can_use_instance === true && Array.isArray(identity.teams)}
    accountId={identity.id} presenceTransport={directoryPresenceTransport} />;
}

function ScopedTeamUnavailable({ locale }: { locale: Locale }) {
  return <><PageHeading title={teamIndexCopy[locale].title}/><Alert variant="warning"><AlertDescription>
    {teamDirectoryCopy[locale].unavailable}
  </AlertDescription></Alert></>;
}

function ScopedTeamWorkspace({ teamId, destination, accountId, locale, expireSession, readOnly, teamName, canReturnToIndex, presenceTransport }: {
  teamId: string; destination: TeamDestination; accountId: string; locale: Locale; expireSession: () => void;
  readOnly: boolean; teamName?: string; canReturnToIndex: boolean; presenceTransport?: Parameters<typeof TeamDirectory>[0]['presenceTransport'];
}) {
  const [search] = usePortalSearchParams();
  const [navigation, setNavigation] = useState<ScopedTeamNavigation | null>();
  const expire = useEffectEvent(expireSession);
  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    readTeamWorkspaceNavigation(teamId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setNavigation(result);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiHttpError && cause.status === 401) expire();
      setNavigation(null);
    });
    return () => controller.abort();
  }, [teamId, readOnly]);
  const t = teamDirectoryCopy[locale];
  const sections = [
    ['members', t.membersSection, true],
    ['invitations', locale === 'id' ? 'Undangan' : 'Invitations', navigation?.invitations],
    ['access-requests', accessTitles[locale].accessRequests, navigation?.access_requests],
    ['activity', activityCopy[locale].title, navigation?.activity],
    ['audit-trail', auditTrailCopy[locale].title, navigation?.audit_trail],
  ] as const;
  const language = search.get('lang');
  const links = sections.filter((section) => section[2]).map(([path, label]) => ({
    href: teamWorkspaceHref(teamId, path, language), name: label, current: destination === path,
  }));
  let content: ReactNode;
  if (destination === 'members') content = <TeamDirectory {...{ accountId, teamId, teamName, locale, readOnly, expireSession, presenceTransport }}/>;
  else if (!readOnly && navigation === undefined) content = <p role="status">{t.sectionsLoading}</p>;
  else if (!readOnly && destination === 'invitations' && navigation?.invitations)
    content = <TeamInvitationsPage {...{ accountId, teamId, teamName, locale, expireSession }}/>;
  else if (!readOnly && destination === 'activity' && navigation?.activity)
    content = <ActivityPage {...{ accountId, teamId, locale, expireSession }} embedded/>;
  else if (!readOnly && destination === 'audit-trail' && navigation?.audit_trail)
    content = <AuditTrailPage {...{ accountId, teamId, teamName, locale, expireSession }} readOnly={false} embedded/>;
  else if (!readOnly && destination === 'access-requests' && navigation?.access_requests)
    content = <><TeamSectionHeading title={accessTitles[locale].accessRequests} description={t.requestsDescription}/>
      <TeamAccessRequests {...{ accountId, teamId, locale, expireSession }}/>
    </>;
  else content = <Alert variant="warning"><AlertDescription>{t.unavailable}</AlertDescription></Alert>;
  return <article className="team-detail">
    <TeamDetailHeader title={teamName?.trim() || teamIndexCopy[locale].title} sectionLabel={t.sections}
      back={canReturnToIndex ? { href: portalHref(workspacePaths.teams, language ? '?' + new URLSearchParams({lang: language}).toString() : ''), label: t.backToTeams } : undefined}
      access={readOnly ? t.readOnly : undefined} sections={links}/>
    <div className="team-detail-content">{content}</div>
  </article>;
}

function rolesHref(path: string, search: URLSearchParams) {
  return workspacePaths.roles + path + (search.size ? '?' + search.toString() : '');
}

function roleInteger(value: string | null, fallback: number) {
  return value && /^[1-9][0-9]{0,14}$/.test(value) ? Number(value) : fallback;
}

function rolesLanguage(search: URLSearchParams) {
  const params = new URLSearchParams();
  const lang = search.get('lang');
  if (lang === 'en' || lang === 'id') params.set('lang', lang);
  return params;
}

function RolesRoute() {
  const { identity } = useWorkspaceOutlet();
  return <RolesIndexWorkspace key={`${identity.id}:${identity.active_team_id ?? 'application'}`} />;
}

function RolesIndexWorkspace() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const [search] = usePortalSearchParams();
  const navigate = usePortalNavigate();
  const activeTeamId = identity.active_team_id ?? undefined;
  const canBrowseScopes = activeTeamId === undefined && identity.can_use_instance === true && Array.isArray(identity.teams);
  // Observer choices are for directory viewing, not role definitions.
  const teams = (identity.teams ?? []).filter((team) => team.read_only !== true);
  const teamMode = canBrowseScopes && search.get('tab') === 'team';
  const selectedTeam = search.get('team');
  const chosen = teams.find((team) => team.id === selectedTeam) ?? (!selectedTeam && teams.length === 1 ? teams[0] : undefined);
  const teamId = teamMode ? chosen?.id : activeTeamId;
  const teamName = teamMode ? chosen?.name : identity.active_team_name ?? undefined;
  const noTeam = teamMode && !teamId;
  const t = roleManagementCopy[locale];
  const restoreControl = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
  const initialPage = teamId ? roleInteger(search.get('page'), 1) : 1;
  const initialRole = roleInteger(search.get('role'), 0) || undefined;
  function scopeChange(tab: 'application' | 'team', focus: string, team?: string) {
    const params = rolesLanguage(search);
    params.set('tab', tab);
    const choice = team ?? search.get('team');
    if (choice && teams.some((item) => item.id === choice)) params.set('team', choice);
    void navigate(rolesHref('', params)).then(() => restoreControl(focus));
  }
  function editorHref(page: number, role?: number) {
    const params = rolesLanguage(search);
    if (teamId) params.set('tab', 'team');
    else if (canBrowseScopes) params.set('tab', 'application');
    if (teamId) params.set('team', teamId);
    else if (selectedTeam && teams.some((item) => item.id === selectedTeam)) params.set('team', selectedTeam);
    if (teamId && page > 1) params.set('page', String(page));
    return rolesHref(role === undefined ? '/create' : `/${role}/edit`, params);
  }
  if (search.get('user') && activeTeamId === undefined && identity.navigation?.users === true) {
    const params = rolesLanguage(search);
    params.set('user', search.get('user')!);
    return <PortalRedirect to={rolesHref('/assignments', params)} replace />;
  }
  return <div className="roles-page">
    <RoleManagement key={JSON.stringify([teamMode, teamId, initialPage, initialRole])}
      teamId={teamId} teamName={teamName} locale={locale} expireSession={expireSession}
      emptyScope={noTeam ? (teams.length ? t.selectTeamFirst : t.noRoleTeams) : undefined}
      {...{ editorHref, initialPage, initialRole }}
      scopeControls={canBrowseScopes && <div className="roles-scope-bar">
        <div className="roles-index-scope" role="group" aria-label={t.roleScope}>
          <button id="roles-scope-app" type="button" aria-pressed={!teamMode} onClick={() => scopeChange('application', 'roles-scope-app')}>{t.appScope}</button>
          <button id="roles-scope-team" type="button" aria-pressed={teamMode} onClick={() => scopeChange('team', 'roles-scope-team')}>{t.teamScope}</button>
        </div>
        {teamMode && teams.length > 0 && <div className="roles-team-picker" data-slot="roles-scope-actions">
          <label className="sr-only" htmlFor="roles-browse-team">{t.chooseTeam}</label>
          <SelectField id="roles-browse-team" nonModal value={chosen?.id ?? 'none'} search={{ label: t.findRoleTeam, empty: t.noRoleTeamMatches }}
            onValueChange={(value) => {
              if (teams.some((team) => team.id === value)) scopeChange('team', 'roles-browse-team', value);
            }}
            options={[...(!chosen ? [{ value: 'none', label: t.chooseTeam }] : []), ...teams.map((team) => ({ value: team.id, label: team.name }))]}/>
          <small>{t.browseHint}</small>
        </div>}
      </div>}
    />
  </div>;
}

export function RolesEditorRoute({ roleId }: { roleId?: number }) {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const [search] = usePortalSearchParams();
  const t = roleManagementCopy[locale];
  const activeTeam = identity.active_team_id ?? undefined;
  const selectedTeam = search.get('team') ?? undefined;
  const browsingTeam = search.get('tab') === 'team';
  const teamId = activeTeam ?? (browsingTeam ? selectedTeam : undefined);
  const memberTeam = identity.teams?.find((team) => team.id === teamId && team.read_only !== true);
  const teamName = teamId ? memberTeam?.name ?? identity.active_team_name ?? undefined : undefined;
  const allowed = activeTeam ? browsingTeam && selectedTeam === activeTeam
    : !browsingTeam || (identity.can_use_instance === true && memberTeam !== undefined);
  const page = teamId ? roleInteger(search.get('page'), 1) : 1;

  function indexHref(role?: number, created?: boolean) {
    const params = rolesLanguage(search);
    const tab = search.get('tab');
    if (tab === 'team' || tab === 'application') params.set('tab', tab);
    if (selectedTeam && !activeTeam) params.set('team', selectedTeam);
    if (page > 1 && !created) params.set('page', String(page));
    if (role) params.set('role', String(role));
    return rolesHref('', params);
  }

  if (!allowed) return <div className="roles-page">
    <PageHeading title={roleId === undefined ? t.createRole : t.editRole}/>
    <Alert variant="warning"><AlertDescription>{t.catalogUnavailable}</AlertDescription></Alert>
    <PortalLink to={indexHref()}>{t.backToRoles}</PortalLink>
  </div>;
  return <RoleEditorPage key={JSON.stringify([identity.id, teamId, page, roleId])}
    accountId={identity.id} {...{ locale, expireSession, teamId, teamName, page, roleId, indexHref }} />;
}

export function RoleAssignmentsRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const [search] = usePortalSearchParams();
  const t = roleManagementCopy[locale];
  if (identity.active_team_id || identity.navigation?.users !== true) return <PortalRedirect to={rolesHref('', rolesLanguage(search))} replace />;
  return <div className="roles-page">
    <PortalLink to={rolesHref('', rolesLanguage(search))}>{t.backToRoles}</PortalLink>
    <InstanceRoleAssignments key={`${identity.id}:${search.get('user') ?? ''}`} accountId={identity.id} {...{ locale, expireSession }}/>
  </div>;
}

function AccessRequestsRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  const teamId = identity.active_team_id ?? undefined;
  return <><h1 className="ui-title">{accessTitles[locale].accessRequests}</h1>
    <AccessRequestMonitor key={teamId ?? 'instance'} accountId={identity.id} teamId={teamId} locale={locale} expireSession={expireSession} /></>;
}

function ActivityRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  return <ActivityPage accountId={identity.id} teamId={identity.active_team_id ?? undefined}
    locale={locale} expireSession={expireSession} />;
}

function AuditTrailRoute() {
  const { identity, locale, expireSession } = useWorkspaceOutlet();
  return <AuditTrailPage accountId={identity.id} teamId={identity.active_team_id ?? undefined} teamName={identity.active_team_name ?? undefined} readOnly={identity.active_team_read_only === true}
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
  module: WorkspaceModule;
  title: (locale: Locale) => string;
  anchor?: (hash: string, locale: Locale) => { id: string; title?: string } | undefined;
  pending?: (hash: string) => ReactNode;
  visit?: ActivityVisit;
};

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    workspace?: WorkspaceRouteHandle;
  }
}

export const workspacePages = {
  dashboard: { title: (locale) => workspaceCopy[locale].dashboard, Component: DashboardRoute, visit: { module: 'dashboard', scope: 'active-team' } },
  users: { title: (locale) => usersTitle[locale], Component: UsersRoute, visit: { module: 'users', scope: 'active-team' } },
  roles: { title: (locale) => accessTitles[locale].roles, Component: RolesRoute },
  teams: { title: (locale) => accessTitles[locale].teams, Component: TeamsRoute },
  accessRequests: { title: (locale) => accessTitles[locale].accessRequests, Component: AccessRequestsRoute },
  activity: { title: (locale) => activityCopy[locale].title, Component: ActivityRoute },
  auditTrail: { title: (locale) => auditTrailCopy[locale].title, Component: AuditTrailRoute },
  diagnostics: { title: (locale) => diagnosticsTitle[locale], Component: DiagnosticsRoute, visit: { module: 'diagnostics', scope: 'instance' } },
  settings: { title: (locale) => settingsTitle[locale], Component: SettingsRoute, visit: { module: 'settings', scope: 'instance' } },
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

export function workspaceRouteOptions<M extends keyof typeof workspacePages>(module: M) {
  const { Component, ...metadata } = workspacePages[module];
  return { component: Component, staticData: { workspace: { module, ...metadata } } };
}

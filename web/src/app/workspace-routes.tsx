import type { Identity } from '@/features/auth';
import { accountSectionFromHash, accountSectionHash, accountSectionId } from '@/features/account/account-sections';
import { AccountPageSkeleton } from '@/features/account/components/account-page-skeleton';
import { directorySectionFromHash } from '@/features/users/directory-sections';
import { accountLayoutCopy } from '@/locales/account';
import type { ReactNode } from 'react';
import { lazy } from 'react';
import { useOutletContext, type RouteObject } from 'react-router';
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
import type { WorkspaceOutletContext } from './portal-workspace';

const ActivityPage = lazy(() => import('@/features/activity/activity-page').then((module) => ({ default: module.ActivityPage })));
const AuditTrailPage = lazy(() => import('@/features/audit-trail/audit-trail-page').then((module) => ({ default: module.AuditTrailPage })));
const AccountPage = lazy(() => import('@/features/account/pages/account-page').then((module) => ({ default: module.AccountPage })));
const TeamDirectory = lazy(() => import('@/features/teams/pages/team-directory').then((module) => ({ default: module.TeamDirectory })));
const UsersDirectory = lazy(() => import('@/features/users/pages/users-directory').then((module) => ({ default: module.UsersDirectory })));
const InstanceSettingsPage = lazy(() => import('@/features/settings/pages/instance-settings').then((module) => ({ default: module.InstanceSettingsPage })));

function DashboardRoute() {
  const { identity, locale, languageQuery, adminLinks } = useOutletContext<WorkspaceOutletContext>();
  return <DashboardPage identity={identity} locale={locale} timeZone={useDisplayTimeZone()} links={{
    users: adminLinks.users && portalHref(adminLinks.users, languageQuery),
    settings: adminLinks.settings && portalHref(adminLinks.settings, languageQuery),
    profile: portalHref(workspacePaths.account + accountSectionHash('profile'), languageQuery),
    security: portalHref(workspacePaths.account + accountSectionHash('security'), languageQuery),
  }} />;
}

function AccountRoute() {
  const { identity, locale, preferences, override, clearOverride, action, controlsDisabled, runAction,
    updateIdentity, expireSession, passwordChanged, authenticatorEnabled, avatar, avatarChanged } = useOutletContext<WorkspaceOutletContext>();
  return <AccountPage avatar={avatar} avatarChanged={avatarChanged} identity={identity} locale={locale} copy={workspaceCopy[locale]}
    preferences={preferences} override={override} clearOverride={clearOverride} action={action}
    controlsDisabled={controlsDisabled || preferences.themeSaving || preferences.themeAnimating}
    runAction={runAction} updateIdentity={updateIdentity} expireSession={expireSession}
    passwordChanged={passwordChanged} authenticatorEnabled={authenticatorEnabled} />;
}

function UsersRoute() {
  const { identity, locale, expireSession } = useOutletContext<WorkspaceOutletContext>();
  const teamId = identity.active_team_id;
  const readOnly = identity.active_team_read_only === true;
  return teamId
    ? <TeamDirectory key={`${teamId}:${readOnly}`} teamId={teamId} readOnly={readOnly}
        teamName={identity.active_team_name} locale={locale} expireSession={expireSession} />
    : <UsersDirectory locale={locale} expireSession={expireSession} />;
}

function ActivityRoute() {
  const { identity, locale, expireSession } = useOutletContext<WorkspaceOutletContext>();
  if (identity.active_team_read_only === true) {
    return <p className="ui-muted">{locale === 'id' ? 'Aktivitas tidak tersedia dalam akses hanya baca.' : 'Activity is unavailable in read-only access.'}</p>;
  }
  return <ActivityPage key={identity.active_team_id ?? 'instance'} teamId={identity.active_team_id ?? undefined}
    locale={locale} expireSession={expireSession} />;
}

function AuditTrailRoute() {
  const { identity, locale, expireSession } = useOutletContext<WorkspaceOutletContext>();
  return <AuditTrailPage key={identity.active_team_id ?? 'instance'} teamId={identity.active_team_id ?? undefined}
    locale={locale} expireSession={expireSession} />;
}

function HelpRoute() {
  const { locale, languageQuery, adminLinks } = useOutletContext<WorkspaceOutletContext>();
  const links = [workspacePaths.dashboard, workspacePaths.account + accountSectionHash('security'), adminLinks.users, adminLinks.settings];
  return <HelpPage locale={locale} links={links.map((link) => link ? portalHref(link, languageQuery) : undefined)} />;
}

function SettingsRoute() {
  const { locale, expireSession } = useOutletContext<WorkspaceOutletContext>();
  return <InstanceSettingsPage locale={locale} expireSession={expireSession} />;
}

function DiagnosticsRoute() {
  const { locale, expireSession } = useOutletContext<WorkspaceOutletContext>();
  return <Diagnostics locale={locale} expireSession={expireSession} />;
}

export type WorkspaceRouteHandle = {
  module: ActivityModule | 'activity' | 'auditTrail';
  title: (locale: Locale) => string;
  gate?: keyof NonNullable<Identity['navigation']>;
  anchor?: (hash: string, locale: Locale) => { id: string; title?: string } | undefined;
  pending?: (hash: string) => ReactNode;
  visit?: ActivityVisit;
};

export const workspacePages = {
  dashboard: { title: (locale) => workspaceCopy[locale].dashboard, Component: DashboardRoute, visit: { module: 'dashboard', scope: 'active-team' } },
  users: { gate: 'users', title: (locale) => usersTitle[locale], Component: UsersRoute, visit: { module: 'users', scope: 'active-team' },
    anchor: (hash) => { const id = directorySectionFromHash(hash); return id ? { id } : undefined; } },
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
  [Module in WorkspaceRouteHandle['module']]: Omit<WorkspaceRouteHandle, 'module' | 'visit'> & Pick<RouteObject, 'Component'>
    & (Module extends ActivityModule ? { visit: ActivityVisit & { module: Module } } : { visit?: never });
};

export function createWorkspaceRoutes(): RouteObject[] {
  return (Object.keys(workspacePages) as (keyof typeof workspacePages)[]).map((module) => {
    const { Component, ...metadata } = workspacePages[module];
    return { path: workspacePaths[module], Component, handle: { module, ...metadata } satisfies WorkspaceRouteHandle };
  });
}

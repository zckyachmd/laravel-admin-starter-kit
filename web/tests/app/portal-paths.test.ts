import { expect, it } from 'vitest';
import { configurePortalPaths, workspacePaths } from '@/app/portal-paths';

it('uses the API-provided portal prefix for section links including sign-in and dashboard', () => {
  configurePortalPaths('console');
  expect(workspacePaths).toEqual({
    login: '/console/login',
    register: '/console/register',
    forgotPassword: '/console/forgot-password',
    resetPassword: '/console/reset-password',
    teamInvitation: '/console/accept-team-invitation',
    dashboard: '/console/dashboard',
    users: '/console/users',
    roles: '/console/roles',
    teams: '/console/teams',
    accessRequests: '/console/access-requests',
    activity: '/console/activity',
    auditTrail: '/console/audit-trail',

    diagnostics: '/console/diagnostics',
    help: '/console/help',
    account: '/console/account',
    settings: '/console/settings',
  });
});

it('uses root URLs when the API returns the default empty prefix', () => {
  configurePortalPaths('');
  expect(workspacePaths).toEqual({
    login: '/login',
    register: '/register',
    forgotPassword: '/forgot-password',
    resetPassword: '/reset-password',
    teamInvitation: '/accept-team-invitation',
    dashboard: '/dashboard',
    users: '/users',
    roles: '/roles',
    teams: '/teams',
    accessRequests: '/access-requests',
    activity: '/activity',
    auditTrail: '/audit-trail',

    diagnostics: '/diagnostics',
    help: '/help',
    account: '/account',
    settings: '/settings',
  });
});

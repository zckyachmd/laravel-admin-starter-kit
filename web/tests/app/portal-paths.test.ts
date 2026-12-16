import { expect, it } from 'vitest';
import { configurePortalPaths, workspacePaths } from '@/app/portal-paths';

it('uses the API-provided portal prefix for section links including sign-in and dashboard', () => {
  configurePortalPaths('console');
  expect(workspacePaths).toEqual({
    login: '/console/login',
    forgotPassword: '/console/forgot-password',
    resetPassword: '/console/reset-password',
    invitation: '/console/accept-invitation',
    teamInvitation: '/console/accept-team-invitation',
    dashboard: '/console/dashboard',
    users: '/console/users',
    activity: '/console/activity',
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
    forgotPassword: '/forgot-password',
    resetPassword: '/reset-password',
    invitation: '/accept-invitation',
    teamInvitation: '/accept-team-invitation',
    dashboard: '/dashboard',
    users: '/users',
    activity: '/activity',
    diagnostics: '/diagnostics',
    help: '/help',
    account: '/account',
    settings: '/settings',
  });
});

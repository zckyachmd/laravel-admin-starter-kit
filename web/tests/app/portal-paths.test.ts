import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('@/lib/api/auth-capabilities');
  vi.resetModules();
});

it('uses the API-provided portal prefix for section links including sign-in and dashboard', async () => {
  vi.doMock('@/lib/api/auth-capabilities', () => ({ authCapabilities: () => ({ portal_prefix: 'console' }) }));

  const { workspacePaths } = await import('@/app/portal-paths');
  expect(workspacePaths).toEqual({
    login: '/console/login',
    forgotPassword: '/console/forgot-password',
    resetPassword: '/console/reset-password',
    invitation: '/console/accept-invitation',
    dashboard: '/console/dashboard',
    users: '/console/users',
    diagnostics: '/console/diagnostics',
    help: '/console/help',
    account: '/console/account',
    settings: '/console/settings',
  });
});

it('uses root URLs when the API returns the default empty prefix', async () => {
  vi.doMock('@/lib/api/auth-capabilities', () => ({ authCapabilities: () => ({ portal_prefix: '' }) }));

  const { workspacePaths } = await import('@/app/portal-paths');
  expect(workspacePaths).toEqual({
    login: '/login',
    forgotPassword: '/forgot-password',
    resetPassword: '/reset-password',
    invitation: '/accept-invitation',
    dashboard: '/dashboard',
    users: '/users',
    diagnostics: '/diagnostics',
    help: '/help',
    account: '/account',
    settings: '/settings',
  });
});

import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('uses the server-provided portal prefix for section links including sign-in and dashboard', async () => {
  const querySelector = vi.fn().mockReturnValue({ content: 'console' });
  vi.stubGlobal('document', { querySelector });

  const { workspacePaths } = await import('@/app/portal-paths');
  expect(querySelector).toHaveBeenCalledWith('meta[name="portal-prefix"]');
  expect(workspacePaths).toEqual({
    login: '/console/login',
    forgotPassword: '/console/forgot-password',
    resetPassword: '/console/reset-password',
    invitation: '/console/accept-invitation',
    dashboard: '/console/dashboard',
    users: '/console/users',
    diagnostics: '/console/diagnostics',
    settings: '/console/settings',
  });
});

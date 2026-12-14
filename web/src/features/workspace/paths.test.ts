import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('uses the server-provided portal prefix for section links without moving the dashboard', async () => {
  const querySelector = vi.fn().mockReturnValue({ content: 'portal' });
  vi.stubGlobal('document', { querySelector });

  const { workspacePaths } = await import('./paths');
  expect(querySelector).toHaveBeenCalledWith('meta[name="portal-prefix"]');
  expect(workspacePaths).toEqual({
    dashboard: '/dashboard',
    users: '/portal/users',
    diagnostics: '/portal/diagnostics',
  });
});

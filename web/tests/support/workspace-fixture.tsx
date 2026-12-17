import type { ComponentProps } from 'react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { vi } from 'vitest';
import { Workspace } from '@/app/portal-workspace';
import { createWorkspaceRoutes } from '@/app/workspace-routes';
import { parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-routing';

export async function workspaceFixture(url: string, overrides: Partial<ComponentProps<typeof Workspace>> = {}) {
  const workspace = createRootRoute({
    component: () => <Workspace locale="en" busy={false}
      identity={{ id: 1, name: 'Test Admin', email: 'admin@example.test',
        navigation: { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true } }}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} {...overrides} />,
  });
  const router = createRouter({ routeTree: workspace.addChildren(createWorkspaceRoutes(workspace)),
    history: createMemoryHistory({ initialEntries: [url] }), parseSearch: parsePortalSearch, stringifySearch: stringifyPortalSearch });
  await router.load();
  return <RouterProvider router={router} />;
}

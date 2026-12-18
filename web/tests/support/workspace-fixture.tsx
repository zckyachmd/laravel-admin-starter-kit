import { fixtureId } from './fixture-id';
import type { ComponentProps } from 'react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { vi } from 'vitest';
import { workspacePaths } from '@/app/portal-paths';
import { Workspace } from '@/app/portal-workspace';
import { workspacePages, workspaceRouteOptions, UsersQueryRoute } from '@/app/workspace-routes';
import { parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-routing';

export async function workspaceFixture(url: string, overrides: Partial<ComponentProps<typeof Workspace>> = {}) {
  const workspace = createRootRoute({
    component: () => <Workspace locale="en" busy={false}
      identity={{ id: fixtureId(1), name: 'Test Admin', email: 'admin@example.test',
        navigation: { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true } }}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} {...overrides} />,
  });
  // Isolate Workspace rendering from the authenticated entry in SSR component tests.
  const users = createRoute({ getParentRoute: () => workspace, id: 'users-query', component: UsersQueryRoute });
  const pages = (Object.keys(workspacePages) as (keyof typeof workspacePages)[])
    .filter((module) => module !== 'users')
    .map((module) => createRoute({ getParentRoute: () => workspace,
      path: workspacePaths[module],
      ...workspaceRouteOptions(module) }));
  const routeTree = workspace.addChildren([...pages, users.addChildren([
    createRoute({ getParentRoute: () => users, path: '/users', ...workspaceRouteOptions('users') }),
  ])]);
  const router = createRouter({ routeTree,
    history: createMemoryHistory({ initialEntries: [url] }), parseSearch: parsePortalSearch, stringifySearch: stringifyPortalSearch });
  await router.load();
  return <RouterProvider router={router} />;
}

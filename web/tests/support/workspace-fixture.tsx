import type { ComponentProps } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { Workspace } from '@/app/portal-workspace';
import { createWorkspaceRoutes } from '@/app/workspace-routes';

export function workspaceFixture(url: string, overrides: Partial<ComponentProps<typeof Workspace>> = {}) {
  const router = createMemoryRouter([{
    element: <Workspace locale="en" busy={false}
      identity={{ id: 1, name: 'Test Admin', email: 'admin@example.test',
        navigation: { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true } }}
      signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} {...overrides} />,
    children: createWorkspaceRoutes(),
  }], { initialEntries: [url] });
  return <RouterProvider router={router} />;
}

import { fixtureId } from '../support/fixture-id';
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { workspaceVisibility, type WorkspaceNavigationIdentity } from '@/app/workspace-access';
import { workspaceNavigation } from '@/app/workspace-navigation';
import { workspacePages, type WorkspaceRouteHandle } from '@/app/workspace-routes';
import { workspacePaths } from '@/app/portal-paths';
import { routeTree } from '@/route-tree.gen';

test('every routed workspace leaf declares metadata and shares its module title with navigation', () => {
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/dashboard'] }) });
  const workspace = Object.values(router.routesById).filter((route) =>
    route.id.startsWith('/_workspace/') && !route.children?.length,
  );
  expect(workspace.length).toBeGreaterThan(0);
  const modules = new Set<string>();
  for (const leaf of workspace) {
    const meta: WorkspaceRouteHandle | undefined = leaf.options.staticData?.workspace;
    expect(meta, leaf.id).toBeDefined();
    if (!meta) continue;
    modules.add(meta.module);
    expect(meta.title('id'), leaf.id).not.toBe('');
    if (leaf.fullPath === workspacePaths[meta.module]) {
      expect(meta.title('en')).toBe(workspacePages[meta.module].title('en'));
    }
  }
  expect([...modules].sort()).toEqual(Object.keys(workspacePages).sort());
});

const navigation = {
  users: true, roles: true, activity: true, audit_trail: true, settings: true,
  diagnostics: true, access_requests: true,
};

test('a direct-route decision and the sidebar/command menu agree for observer and team transitions', () => {
  const contexts: WorkspaceNavigationIdentity[] = [
    { navigation },
    { navigation, active_team_id: fixtureId(3) },
    { navigation, active_team_id: fixtureId(3), active_team_read_only: true },
    { navigation: { users: false, roles: false, activity: false, audit_trail: false, settings: false, diagnostics: false }, active_team_id: fixtureId(3) },
  ];
  const visibleModules = ['users', 'teams', 'roles', 'activity', 'auditTrail', 'accessRequests', 'settings', 'diagnostics'] as const;
  for (const identity of contexts) {
    const allowed = workspaceVisibility(identity);
    const result = workspaceNavigation('en', identity);
    const sidebar = result.sections.flatMap(section => section.items.map(item => item.path));
    const commands = result.commandSections.flatMap(section => section.items.map(item => item.path));
    for (const module of visibleModules) {
      expect(sidebar.includes(workspacePaths[module]), module).toBe(allowed[module]);
      expect(commands.includes(workspacePaths[module]), module).toBe(allowed[module]);
    }
  }
  expect(workspaceVisibility(contexts[0]!).users).toBe(true);
  expect(workspaceVisibility(contexts[1]!)).toMatchObject({ users: false, teams: true, activity: true, auditTrail: true });
  expect(workspaceVisibility(contexts[2]!)).toMatchObject({ users: false, teams: true, roles: false, activity: false, auditTrail: false, accessRequests: false });
});

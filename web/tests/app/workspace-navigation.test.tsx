import { expect, test } from 'vitest';
import { workspaceNavigation } from '@/app/workspace-navigation';
import { configurePortalPaths } from '@/app/portal-paths';

test('sidebar, command and breadcrumb use the same visible sections and real destinations', () => {
  configurePortalPaths('workspace');
  try {
    const navigation = workspaceNavigation('en', false);
    expect(navigation.sections.map(({ label }) => label)).toEqual(['Workspace', 'Access', 'Monitoring', 'Administration']);
    for (const path of ['/users', '/activity', '/settings', '/diagnostics']) {
      const href = '/workspace' + path;
      const section = navigation.commandSections.find(({ items }) => items.some((item) => item.path === href));
      expect(navigation.sectionFor(href)).toBe(section?.label);
    }
    expect(navigation.destinationFor('/workspace/users#users-roles')?.name).toBe('Role access');
    expect(navigation.sections.flatMap(({ items }) => items.map(({ path }) => path))).not.toContain('/workspace/help');
    expect(navigation.destinationFor('/workspace/help')).toBeDefined();
    expect(navigation.accountItems.some(({ path }) => path === '/workspace/help')).toBe(true);
  } finally {
    configurePortalPaths('');
  }
});

test('read-only team scope omits write-oriented role and unavailable monitoring destinations', () => {
  const navigation = workspaceNavigation('id', true);
  expect(navigation.sections.map(({ label }) => label)).toEqual(['Ruang kerja', 'Akses', 'Administrasi']);
  expect(navigation.sectionFor('/users')).toBe('Akses');
  expect(navigation.destinationFor('/users')).toBeDefined();
  expect(navigation.destinationFor('/activity')).toBeUndefined();
  expect(navigation.destinationFor('/users#users-roles')).toBeUndefined();
});

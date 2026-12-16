import { expect, test } from 'vitest';
import { workspaceNavigation } from '@/app/workspace-navigation';
import { configurePortalPaths } from '@/app/portal-paths';

const navigation = { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true };

test('sidebar, command and breadcrumb use the same visible sections and real destinations', () => {
  configurePortalPaths('workspace');
  try {
    const view = workspaceNavigation('en', { navigation });
    expect(view.sections.map(({ label }) => label)).toEqual(['Workspace', 'Access', 'Monitoring', 'Administration']);
    for (const path of ['/users', '/activity', '/settings', '/diagnostics']) {
      const href = '/workspace' + path;
      const section = view.commandSections.find(({ items }) => items.some((item) => item.path === href));
      expect(view.sectionFor(href)).toBe(section?.label);
    }
    expect(view.destinationFor('/workspace/users#users-roles')?.name).toBe('Role access');
    expect(view.sections.flatMap(({ items }) => items.map(({ path }) => path))).not.toContain('/workspace/help');
    expect(view.destinationFor('/workspace/help')).toBeDefined();
    expect(view.accountItems.some(({ path }) => path === '/workspace/help')).toBe(true);
  } finally {
    configurePortalPaths('');
  }
});

test('read-only team scope omits write-oriented role and unavailable monitoring destinations', () => {
  const view = workspaceNavigation('id', { active_team_read_only: true, navigation });
  expect(view.sections.map(({ label }) => label)).toEqual(['Ruang kerja', 'Akses', 'Administrasi']);
  expect(view.sectionFor('/users')).toBe('Akses');
  expect(view.destinationFor('/users')).toBeDefined();
  expect(view.destinationFor('/activity')).toBeUndefined();
  expect(view.destinationFor('/users#users-roles')).toBeUndefined();
});

test('missing or explicitly denied grants never create admin links in either projection or Help', () => {
  for (const grants of [undefined, { ...navigation, users: false, activity: false, settings: false, diagnostics: false }]) {
    const view = workspaceNavigation('en', { navigation: grants });
    expect(view.sections.map(({ label }) => label)).toEqual(['Workspace']);
    expect(view.destinationFor('/users#users-roles')).toBeUndefined();
    expect(view.adminLinks).toEqual({ users: undefined, settings: undefined });
  }
});

test('audit is a separate permission and absent for observers', () => {
  const view = workspaceNavigation('en', { navigation: { ...navigation, activity: false, audit_trail: true } });
  expect(view.sectionFor('/audit-trail')).toBe('Monitoring');
  expect(view.destinationFor('/audit-trail')?.name).toBe('Audit trail');
  expect(view.destinationFor('/activity')).toBeUndefined();
  const observer = workspaceNavigation('en', { active_team_read_only: true, navigation: { ...navigation, audit_trail: true } });
  expect(observer.destinationFor('/audit-trail')).toBeUndefined();
});

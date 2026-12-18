import { fixtureId } from '../support/fixture-id';
import { expect, test } from 'vitest';
import { workspaceNavigation } from '@/app/workspace-navigation';
import { configurePortalPaths } from '@/app/portal-paths';

const navigation = { users: true, roles: true, access_requests: true, activity: true, audit_trail: false, settings: true, diagnostics: true };

test('sidebar, command and breadcrumb use the same visible sections and real destinations', () => {
  configurePortalPaths('workspace');
  try {
    const view = workspaceNavigation('en', { navigation });
    expect(view.sections.map(({ label }) => label)).toEqual(['Workspace', 'Access', 'Monitoring', 'Administration']);
    for (const path of ['/users', '/roles', '/access-requests', '/activity', '/settings', '/diagnostics']) {
      const href = '/workspace' + path;
      const section = view.commandSections.find(({ items }) => items.some((item) => item.path === href));
      expect(view.sectionFor(href)).toBe(section?.label);
    }
    expect(view.destinationFor('/workspace/roles')?.name).toBe('Roles');
    expect(view.sections.flatMap(({ items }) => items.map(({ path }) => path))).not.toContain('/workspace/help');
    expect(view.destinationFor('/workspace/help')).toBeDefined();
    expect(view.accountItems.some(({ path }) => path === '/workspace/help')).toBe(true);
  } finally {
    configurePortalPaths('');
  }
});

test('read-only team scope omits write-oriented role and unavailable monitoring destinations', () => {
  const view = workspaceNavigation('id', { active_team_id: fixtureId(4), active_team_read_only: true, navigation });
  expect(view.sections.map(({ label }) => label)).toEqual(['Ruang kerja', 'Akses', 'Administrasi']);
  expect(view.sectionFor('/teams')).toBe('Akses');
  expect(view.destinationFor('/users')).toBeUndefined();
  expect(view.destinationFor('/activity')).toBeUndefined();
  expect(view.destinationFor('/roles')).toBeUndefined();
  expect(view.destinationFor('/access-requests')).toBeUndefined();
});

test('missing or explicitly denied grants never create admin links in either projection or Help', () => {
  for (const grants of [undefined, { ...navigation, users: false, roles: false, access_requests: false, activity: false, settings: false, diagnostics: false }]) {
    const view = workspaceNavigation('en', { navigation: grants });
    expect(view.sections.map(({ label }) => label)).toEqual(['Workspace']);
    expect(view.destinationFor('/roles')).toBeUndefined();
  expect(view.destinationFor('/access-requests')).toBeUndefined();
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

test('team switcher recipients can open Teams from instance without granting instance Users', () => {
  const nav = workspaceNavigation('en', { navigation: { ...navigation, users: false }, teams: [{ id: fixtureId(1), name: 'Example' }] });
  expect(nav.destinationFor('/teams')?.name).toBe('Teams');
  expect(nav.destinationFor('/users')).toBeUndefined();
});

test('orders access links as teams, roles then users in sidebar and command search', () => {
  const view = workspaceNavigation('id', { navigation: { ...navigation, roles: true, users: true }, teams: [{ id: fixtureId(1), name: 'Example' }] });
  const access = view.sections.find(({ label }) => label === 'Akses');
  expect(access?.items.slice(0, 3).map(({ path }) => path)).toEqual(['/teams', '/roles', '/users']);
  expect(view.commandSections.find(({ label }) => label === 'Akses')?.items.slice(0, 3).map(({ path }) => path))
    .toEqual(['/teams', '/roles', '/users']);
});

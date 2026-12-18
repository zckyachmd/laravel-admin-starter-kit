import { renderToStaticMarkup } from 'react-dom/server';
import { PortalRouterFixture } from '../support/portal-router-fixture';
import { expect, test, vi } from 'vitest';
import { PortalLayout } from '@/layouts/portal-layout';
import { workspaceCopy } from '@/locales/workspace';

test('renders only supplied controls and marks the real link within a submenu', () => {
  const markup = renderToStaticMarkup(
    <PortalRouterFixture initialEntries={['/workspace/users/roles?lang=en']}>
      <PortalLayout locale="en" loading={false} identity={{ name: 'Demo Account', email: 'demo@example.test' }}
        labels={workspaceCopy.en} sections={[
          { label: 'Administration', items: [{ name: 'Users', path: '/workspace/users', icon: <path />,
            children: [{ name: 'Directory', path: '/workspace/users' }, { name: 'Roles', path: '/workspace/users/roles' }] }] },
        ]} languageQuery="?lang=en" breadcrumbParents={[{ label: "Dashboard", path: "/workspace/dashboard" }, { label: "Administration" }, { label: "Users", path: "/workspace/users" }]} currentTitle="Roles"
        controlsDisabled={false} signingOut={false} signOut={vi.fn()}
        brand={{ name: 'An unusually long Portal brand', shortName: 'Portal', tagline: 'Workspace' }}
        footerActions={<a href="/workspace/help">Help</a>}>
        <h1>Roles</h1>
      </PortalLayout>
    </PortalRouterFixture>,
  );
  const homeCrumb = markup.match(/<a[^>]+href="\/workspace\/dashboard\?lang=en"[^>]*>.*?<\/a>/)?.[0];
  expect(homeCrumb).toContain('<span>Dashboard</span>');
  expect(homeCrumb).toMatch(/<svg(?=[^>]*aria-hidden="true")(?=[^>]*portal-breadcrumb-home)[^>]*>/);
  expect(markup).toContain('<span aria-current="page" title="Roles">Roles</span>');
  expect(markup).toContain('title="An unusually long Portal brand"');
  expect(markup).toContain('>An unusually long Portal brand</strong>');
  expect(markup).toContain('>Workspace</small>');
  expect(markup).toContain('aria-expanded="true"');
  expect(markup).toMatch(/aria-current="page"[^>]+href="\/workspace\/users\/roles\?lang=en"/);
  expect(markup).toContain('<div class="portal-footer-actions"><a href="/workspace/help">Help</a>');
  expect(markup).not.toContain('portal-shell-team');
});

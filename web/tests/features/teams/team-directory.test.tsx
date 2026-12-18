import { fixtureId } from '../../support/fixture-id';
import { renderToReadableStream } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-routing';
import { expect, test, vi } from 'vitest';
import { TeamDirectory } from '@/features/teams/pages/team-directory';
import { exportTeamUsersHref } from '@/features/teams/api/team-directory-api';

test('team directory restores bookmarked search and keeps export scoped to the team', async () => {
  const root = createRootRoute();
  const users = createRoute({ getParentRoute: () => root, path: '/users',
    component: () => <TeamDirectory accountId={fixtureId(7)} teamId={fixtureId(12)} locale="id" readOnly expireSession={vi.fn()} />,
  });
  const history = createMemoryHistory({ initialEntries: ['/users?lang=id&q=Foo%20%26%20Bar&page=2#users-roles'] });
  const router = createRouter({ routeTree: root.addChildren([users]), history,
    parseSearch: parsePortalSearch, stringifySearch: stringifyPortalSearch });
  await router.load();
  const stream = await renderToReadableStream(<RouterProvider router={router} />);
  await stream.allReady;
  const markup = await new Response(stream).text();

  expect(markup).toContain('Cari nama atau email');
  expect(markup).toContain('value="Foo &amp; Bar"');
  expect(markup).not.toContain('id="users-access-requests"');
  expect(exportTeamUsersHref(fixtureId(12), { q: 'Foo & Bar', status: 'active', role: 'member', sort: 'name_desc' }, 'xlsx'))
    .toBe(`/api/v1/teams/${fixtureId(12)}/users/export?format=xlsx&q=Foo+%26+Bar&status=active&role=member&sort=name_desc`);
  expect(exportTeamUsersHref(fixtureId(12), {}, 'csv')).toBe(`/api/v1/teams/${fixtureId(12)}/users/export?format=csv`);
});

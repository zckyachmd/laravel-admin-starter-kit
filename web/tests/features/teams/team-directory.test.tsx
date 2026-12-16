import { renderToReadableStream } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';
import { TeamDirectory } from '@/features/teams/pages/team-directory';
import { exportTeamUsersHref } from '@/features/teams/api/team-directory-api';

test('team directory restores bookmarked search and keeps export scoped to the team', async () => {
  const router = createMemoryRouter([{
    path: '/users',
    element: <TeamDirectory accountId={7} teamId={12} locale="id" readOnly expireSession={vi.fn()} />,
  }], { initialEntries: ['/users?lang=id&q=Foo%20%26%20Bar&page=2#users-roles'] });
  const stream = await renderToReadableStream(<RouterProvider router={router} />);
  await stream.allReady;
  const markup = await new Response(stream).text();

  expect(markup).toContain('Cari anggota');
  expect(markup).toContain('value="Foo &amp; Bar"');
  expect(markup).not.toContain('id="users-access-requests"');
  expect(exportTeamUsersHref(12, 'Foo & Bar')).toBe('/api/v1/teams/12/users/export?q=Foo%20%26%20Bar');
  expect(exportTeamUsersHref(12)).toBe('/api/v1/teams/12/users/export');
});

import { fixtureId } from '../../../support/fixture-id';
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { backToDirectoryLink, directoryReturnSearch, userDetailLink, userRolesLink } from '@/features/users/lib/user-detail-links';
import { parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-url';
import { routeTree } from '@/route-tree.gen';

for (const prefix of ['', '/workspace']) {
  test('typed user navigation preserves detail and return queries with basepath ' + (prefix || '(root)'), async () => {
    const router = createRouter({ routeTree, basepath: prefix || '/',
      history: createMemoryHistory({ initialEntries: [prefix + '/users'] }),
      parseSearch: parsePortalSearch, stringifySearch: stringifyPortalSearch });
    await router.load();

    const origin = 'https://example.test';
    const target = new URL(router.buildLocation(userDetailLink(fixtureId(42), 'security', '?q=Nara+Putri&lang=id&status=active')).publicHref, origin);
    expect(target.pathname).toBe(prefix + `/users/${fixtureId(42)}`);
    expect(target.searchParams.get('tab')).toBe('security');
    expect(target.searchParams.get('action')).toBeNull();
    expect(target.searchParams.get('from')).toBe('q=Nara+Putri&lang=id&status=active');
    expect(target.searchParams.get('lang')).toBe('id');

    const options = backToDirectoryLink(directoryReturnSearch(target.searchParams.get('from') + '&foreign=drop&q=second', 'en'), fixtureId(42));
    const back = new URL(router.buildLocation(options).publicHref, origin);
    expect(back.pathname).toBe(prefix + '/users');
    expect(back.searchParams.getAll('q')).toEqual(['Nara Putri', 'second']);
    expect(back.searchParams.get('status')).toBe('active');
    expect(back.searchParams.get('lang')).toBe('en');
    expect(back.searchParams.has('foreign')).toBe(false);
    expect(options.state.portal.focusDirectoryUser).toBe(fixtureId(42));

    const roles = new URL(router.buildLocation(userRolesLink(fixtureId(42), 'id')).publicHref, origin);
    expect(roles.pathname).toBe(prefix + '/roles/assignments');
    expect(roles.searchParams.get('user')).toBe(fixtureId(42));
    expect(roles.searchParams.get('lang')).toBe('id');
  });
}

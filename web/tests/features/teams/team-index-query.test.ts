import { expect, it } from 'vitest';
import { readTeamIndexQuery, teamIndexSearch, teamIndexSortHeader } from '@/features/teams/lib/team-index-query';

it('persists Owner/Members sorting, status, and search without disturbing portal URL state', () => {
  const search = new URLSearchParams('lang=id&q=Bima&status=archived&page=7&sort=owner_desc');
  expect(readTeamIndexQuery(search)).toEqual({ q: 'Bima', status: 'archived', sort: 'owner_desc', page: 7 });
  expect(teamIndexSearch(search, { ...readTeamIndexQuery(search), sort: 'members_desc', page: undefined }).toString())
    .toBe('lang=id&q=Bima&status=archived&sort=members_desc');
  expect(teamIndexSortHeader('owner', 'owner_desc')).toEqual({ direction: 'descending', next: 'owner_asc' });
  expect(teamIndexSortHeader('members', 'owner_desc')).toEqual({ direction: undefined, next: 'members_desc' });
  expect(teamIndexSortHeader('name', undefined)).toEqual({ direction: 'ascending', next: 'name_desc' });
  expect(teamIndexSortHeader('status', 'status_asc')).toEqual({ direction: 'ascending', next: 'status_desc' });
  expect(readTeamIndexQuery(new URLSearchParams('sort=status_desc')).sort).toBe('status_desc');
});

it('normalizes unknown filters and invalid or over-limit API pages', () => {
  expect(readTeamIndexQuery(new URLSearchParams('status=other&sort=broken&page=10001'))).toEqual({
    q: undefined, status: undefined, sort: undefined, page: undefined,
  });
  expect(readTeamIndexQuery(new URLSearchParams('page=10000')).page).toBe(10000);
  expect(readTeamIndexQuery(new URLSearchParams('page=2e3')).page).toBeUndefined();
  expect(readTeamIndexQuery(new URLSearchParams({ q: '😀'.repeat(101) })).q).toBe('😀'.repeat(100));
});

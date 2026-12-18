export const teamIndexSorts = {
  name: ['name_asc', 'name_desc'],
  owner: ['owner_asc', 'owner_desc'],
  members: ['members_asc', 'members_desc'],
  status: ['status_asc', 'status_desc'],
} as const;

export type TeamIndexColumn = keyof typeof teamIndexSorts;
export type TeamIndexSort = typeof teamIndexSorts[TeamIndexColumn][number];
export type TeamIndexStatus = 'active' | 'archived';
export const teamIndexMaxSearch = 100;

export type TeamIndexQuery = {
  q?: string;
  status?: TeamIndexStatus;
  sort?: TeamIndexSort;
  page?: number;
};

export function readTeamIndexQuery(search: URLSearchParams): TeamIndexQuery {
  const q = [...(search.get('q') ?? '').trim()].slice(0, teamIndexMaxSearch).join('');
  const status = search.get('status');
  const sort = search.get('sort');
  const rawPage = search.get('page') ?? '';
  const page = Number(rawPage);
  return {
    q: q || undefined,
    status: status === 'active' || status === 'archived' ? status : undefined,
    sort: Object.values(teamIndexSorts).flat().find((candidate) => candidate === sort && candidate !== 'name_asc'),
    page: /^\d{1,6}$/.test(rawPage) && page > 1 && page <= 10000 ? page : undefined,
  };
}

export function teamIndexSearch(search: URLSearchParams, query: TeamIndexQuery) {
  const result = new URLSearchParams(search);
  for (const field of ['q', 'status', 'sort', 'page'] as const) {
    const value = query[field];
    if (!value || value === 'name_asc' || (field === 'page' && value === 1)) result.delete(field);
    else result.set(field, String(value));
  }
  return result;
}

export function teamIndexSortHeader(column: TeamIndexColumn, sort: TeamIndexSort | undefined) {
  const [ascending, descending] = teamIndexSorts[column];
  const current = sort ?? 'name_asc';
  if (current === ascending) return { direction: 'ascending' as const, next: descending };
  if (current === descending) return { direction: 'descending' as const, next: ascending };
  return { direction: undefined, next: column === 'members' ? descending : ascending };
}

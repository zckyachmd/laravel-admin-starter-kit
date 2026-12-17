import { ChevronDownIcon, ListFilterIcon, SearchIcon, UserCheckIcon, UsersRoundIcon, UserXIcon, XIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { tablePageSizes } from '@/components/data-table-pager';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Locale } from '@/locales';
import { directoryPagingCopy, directoryUi, usersDirectoryCopy } from '@/locales/users';
import { UsersExportMenu } from '../components/users-export-menu';
import { DirectoryFilters } from '../components/directory-filters';
import { DirectoryResults } from '../components/directory-results';
import type { DirectoryPresence } from '../components/user-summary';
import { maxSearchLength, usersQuery, type UsersQuery } from '../api/users-api';
import { useUserDirectory } from '../hooks/use-users-query';
import './users-directory.css';

export function UsersDirectory({ accountId, locale, expireSession, getPresence, canManageRoles = false, backgroundSearch }: { accountId: number; locale: Locale; expireSession: () => void; canManageRoles?: boolean; getPresence?: DirectoryPresence; backgroundSearch?: URLSearchParams }) {
  const t = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const { state: locationState, key: locationKey } = useLocation();
  const [locationSearch, setSearch] = useSearchParams();
  const search = backgroundSearch ?? locationSearch;
  const { q, status, page, sort, team_id } = usersQuery(search);
  const mode = search.get('view') === 'page' || (search.has('page') && !search.has('view')) ? 'page' : 'cursor';
  const pageSize = tablePageSizes.find((size) => String(size) === search.get('per_page')) ?? 25;
  const labels = directoryPagingCopy[locale];
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterCount = Number(status !== undefined) + Number(team_id !== undefined);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!backgroundSearch && locationState?.focusDirectory === true) title.current?.focus();
  }, [backgroundSearch, locationKey, locationState]);
  const directory = useUserDirectory(accountId, mode, { q, status, sort, team_id,
    ...(mode === 'page' ? { page, per_page: pageSize } : { pagination: 'cursor', per_page: 25 }),
  }, expireSession);
  const { key, result, priorMeta } = directory;
  const meta = typeof result === 'object' ? result.meta : undefined;
  const stats = meta?.stats ?? priorMeta?.stats;
  const number = new Intl.NumberFormat(locale);
  const team = team_id === undefined ? undefined : priorMeta?.teams?.find(({ id }) => id === team_id);

  function navigate(next: UsersQuery) {
    const params = new URLSearchParams(search);
    for (const name of Object.keys(next) as Array<keyof UsersQuery>) {
      const value = next[name];
      if (value === undefined || (name === 'page' && value === 1) || (name === 'sort' && value === 'name_asc')) params.delete(name);
      else params.set(name, String(value));
    }
    if (mode === 'page' && !params.has('page') && !params.has('view')) params.set('view', 'page');
    if (params.toString() !== search.toString()) setSearch(params);
  }
  function changeTable(nextMode: 'page' | 'cursor') {
    setSearch((current) => {
      const next = new URLSearchParams(current);
      next.set('view', nextMode);
      next.delete('page');
      return next;
    });
  }
  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    if (typeof value === 'string') navigate({ q: usersQuery(new URLSearchParams({ q: value })).q, page: 1 });
  }
  function reload() {
    title.current?.focus();
    directory.reload();
  }

  const metrics = [
    { kind: 'total', label: ui.total, value: stats?.total, Icon: UsersRoundIcon },
    { kind: 'active', label: t.active, value: stats?.active, Icon: UserCheckIcon },
    { kind: 'disabled', label: t.disabled, value: stats?.disabled, Icon: UserXIcon },
  ] as const;
  return <div className="users-directory">
    <header className="users-directory-heading">
      <h1 className="ui-title" ref={title} tabIndex={-1}>{t.title}</h1>
      <p>{ui.description}</p>
    </header>
    <dl className="users-metrics">
      {metrics.map(({ kind, label, value, Icon }) => <div key={kind} className="users-metric" data-kind={kind}>
        <dt><span className="users-metric-icon" aria-hidden="true"><Icon size={16} /></span><span>{label}</span></dt>
        <dd>{typeof value === 'number' ? number.format(value) : result === undefined ? <Skeleton aria-hidden="true" /> : '—'}</dd>
      </div>)}
    </dl>
    <section className="users-panel">
      <div className="users-toolbar">
        <form key={q ?? ''} role="search" aria-label={t.title} onSubmit={applySearch}>
          <label className="users-search">
            <span className="sr-only">{t.search}</span><SearchIcon size={17} aria-hidden="true" />
            <input className="ui-input" name="q" type="text" inputMode="search" placeholder={t.search} defaultValue={q ?? ''} maxLength={maxSearchLength} />
          </label>
          {q && <Button type="button" variant="ghost" className="users-search-clear" aria-label={labels.clearQuery}
            onClick={() => navigate({ q: undefined, page: 1 })}><XIcon size={16} aria-hidden="true" /></Button>}
        </form>
        <Button ref={filterTrigger} type="button" variant="secondary" className="users-filter-toggle"
          aria-expanded={filtersOpen} aria-controls={filtersOpen ? filtersId : undefined} onClick={() => setFiltersOpen((value) => !value)}>
          <ListFilterIcon size={16} aria-hidden="true" />{ui.filters}
          {filterCount > 0 && <span className="users-count">{filterCount}</span>}
          <ChevronDownIcon size={14} aria-hidden="true" className="users-filter-chevron" />
        </Button>
        {meta?.can_export && <UsersExportMenu accountId={accountId} locale={locale} query={{ q, status, sort, team_id }}
          total={meta.total} filterCount={filterCount} expireSession={expireSession} />}
      </div>
      <DirectoryFilters open={filtersOpen} id={filtersId} locale={locale} query={{ status, sort, team_id }} teams={priorMeta?.teams}
        apply={navigate} close={() => { setFiltersOpen(false); filterTrigger.current?.focus({ preventScroll: true }); }} />
      <div className="users-toolbar-summary">
        <span aria-live="polite">{meta ? ui.results(number.format(meta.total)) : ''}</span>
        <div className="users-summary-controls">
        <Select value={mode} onValueChange={(value) => { if (value === 'page' || value === 'cursor') changeTable(value); }}>
          <SelectTrigger aria-label={labels.mode} className="users-table-mode"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="cursor">{labels.scroll}</SelectItem><SelectItem value="page">{labels.pages}</SelectItem></SelectContent>
        </Select>
          <div className="users-filter-chips">
          {status && <Button variant="ghost" onClick={() => navigate({ status: undefined, page: 1 })}>
            {status === 'active' ? t.active : t.disabled}<XIcon size={12} aria-hidden="true" />
          </Button>}
          {team && <Button variant="ghost" onClick={() => navigate({ team_id: undefined, page: 1 })}>{team.name}<XIcon size={12} aria-hidden="true" /></Button>}
          </div>
        </div>
      </div>
      <DirectoryResults key={key} accountId={accountId} canManageRoles={canManageRoles} locale={locale} query={{ q, status, page, sort, team_id }} result={result} expireSession={expireSession}
        pendingPage={directory.pendingPage}
        table={mode === 'cursor' ? { mode, state: directory.tail, loadMore: directory.loadMore, copy: labels }
          : { mode, pageSize, loading: labels.loading, copy: {
            label: t.pages, range: ui.range, previous: t.previous, next: t.next, first: labels.first, last: labels.last,
            jump: labels.jump, count: (value) => labels.of + ' ' + value,
          } }}
        setQuery={navigate} reload={reload} statusChanged={directory.statusChanged} getPresence={getPresence} restoreDirectoryFocus={() => title.current?.focus()} />
    </section>
  </div>;
}

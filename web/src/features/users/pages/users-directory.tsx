import { ChevronDownIcon, ListFilterIcon, SearchIcon, XIcon } from 'lucide-react';
import { useCallback, useEffectEvent, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { tablePageSizes, type TablePageSize } from '@/components/data-table-pager';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { directoryPagingCopy, directoryUi, usersDirectoryCopy } from '@/locales/users';
import { UsersExportMenu } from '../components/users-export-menu';
import { DirectoryFilters } from '../components/directory-filters';
import { DirectoryResults } from '../components/directory-results';
import type { DirectoryPresence } from '../components/user-summary';
import { listUsers, maxSearchLength, usersQuery, type UsersPage, type UsersQuery } from '../api/users-api';
import './users-directory.css';

type Result = UsersPage | 'failed' | 'forbidden' | 'missing';
type Snapshot = { key: string; result: Result };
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
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const expire = useEffectEvent(expireSession);
  const load = useRef<AbortController>(null);
  const [tail, setTail] = useState<{ key: string; state: 'loading' | 'failed' }>();
  const lastCursor = useRef<string>(undefined);

  const key = JSON.stringify([q, status, page, sort, team_id, revision, mode, pageSize]);
  const result = snapshot?.key === key ? snapshot.result : undefined;
  const meta = typeof result === 'object' ? result.meta : undefined;
  const priorMeta = typeof snapshot?.result === 'object' ? snapshot.result.meta : undefined;
  const stats = meta?.stats ?? priorMeta?.stats;
  const number = new Intl.NumberFormat(locale);
  const team = team_id === undefined ? undefined : priorMeta?.teams?.find(({ id }) => id === team_id);

  useLayoutEffect(() => {
    const controller = new AbortController();
    listUsers({ q, status, sort, team_id, per_page: mode === 'page' ? pageSize : 25,
      ...(mode === 'page' ? { page } : { pagination: 'cursor' as const }) }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setSnapshot({ key, result: data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const code = error instanceof ApiHttpError ? error.status : undefined;
      if (code === 401) expire();
      else setSnapshot({ key, result: code === 403 ? 'forbidden' : code === 404 ? 'missing' : 'failed' });
    });
    return () => {
      controller.abort();
      load.current?.abort();
      load.current = null;
      lastCursor.current = undefined;
    };
  }, [q, status, page, sort, team_id, key, mode, pageSize]);

  const cursor = mode === 'cursor' ? meta?.next_cursor : undefined;
  const loadMore = useCallback(() => {
    if (!cursor || load.current || cursor === lastCursor.current) return;
    const controller = new AbortController();
    load.current = controller;
    setTail({ key, state: 'loading' });
    void listUsers({ q, status, sort, team_id, pagination: 'cursor', per_page: 25, cursor }, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      lastCursor.current = cursor;
      setSnapshot((current) => {
        if (current?.key !== key || typeof current.result !== 'object') return current;
        const existing = new Set(current.result.data.map(({ id }) => id));
        return { key, result: { data: [...current.result.data, ...data.data.filter(({ id }) => !existing.has(id))],
          meta: { ...current.result.meta, next_cursor: data.meta.next_cursor === cursor ? null : data.meta.next_cursor } } };
      });
      setTail(undefined);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expireSession();
      else if (error instanceof ApiHttpError && (error.status === 403 || error.status === 404)) {
        setSnapshot({ key, result: error.status === 403 ? 'forbidden' : 'missing' });
      } else setTail({ key, state: 'failed' });
    }).finally(() => { if (load.current === controller) load.current = null; });
  }, [cursor, key, q, status, sort, team_id, expireSession]);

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
  function changeTable(nextMode: 'page' | 'cursor', size: TablePageSize = pageSize) {
    setSearch((current) => {
      const next = new URLSearchParams(current);
      next.set('view', nextMode);
      next.delete('page');
      if (size === 25) next.delete('per_page');
      else next.set('per_page', String(size));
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
    setRevision((value) => value + 1);
  }

  return <div className="users-directory">
    <h1 className="ui-title" ref={title} tabIndex={-1}>{t.title}</h1>
    <div className="users-metrics-block">
      <p>{ui.audiences}</p>
      <dl className="users-metrics">
        {[[ui.total, stats?.total], [t.active, stats?.active], [t.disabled, stats?.disabled]].map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{typeof value === 'number' ? number.format(value) : result === undefined ? <Skeleton aria-hidden="true" /> : '—'}</dd></div>)}
      </dl>
    </div>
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
      {filtersOpen && <DirectoryFilters id={filtersId} locale={locale} query={{ status, sort, team_id }} teams={priorMeta?.teams}
        apply={navigate} close={() => { setFiltersOpen(false); filterTrigger.current?.focus({ preventScroll: true }); }} />}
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
        table={mode === 'cursor' ? { mode, state: tail?.key === key ? tail.state : cursor ? 'ready' : 'end', loadMore, copy: labels }
          : { mode, pageSize, changeSize: (size) => changeTable('page', size), copy: {
            label: t.pages, range: ui.range, previous: t.previous, next: t.next, first: labels.first, last: labels.last,
            size: labels.size, sizeLabel: (value) => value + labels.suffix, jump: labels.jump, count: (value) => labels.of + ' ' + value,
          } }}
        setQuery={navigate} reload={reload} getPresence={getPresence} restoreDirectoryFocus={() => title.current?.focus()} />
    </section>
  </div>;
}

import { ChevronDownIcon, ListFilterIcon, SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { usePortalLocation, usePortalSearchParams } from '@/lib/portal-routing';
import { UserDirectoryPresenceContext } from '../user-directory-presence-context';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Badge } from '@/components/ui/badge';
import { tablePageSizes } from '@/components/data-table-pager';
import type { Locale } from '@/locales';
import { directoryPagingCopy, directoryUi, usersDirectoryCopy } from '@/locales/users';
import { UsersExportMenu } from '../components/users-export-menu';
import { DirectoryStats } from '../components/directory-stats';
import { DirectoryColumnsMenu } from '../components/directory-table-controls';
import { directoryExportColumns, readDirectoryColumns, writeDirectoryColumns, type OptionalDirectoryColumn } from '../lib/directory-columns';
import { DirectoryFilters, directoryDebounce, type DirectoryFilterHandle } from '../components/directory-filters';
import { directoryRoleLabel } from '../components/user-summary';
import type { DirectorySort, DirectorySortColumn } from '../lib/directory-sort';
import { DirectoryResults } from '../components/directory-results';
import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import { maxSearchLength, usersQuery, type UsersQuery } from '../api/users-api';
import { useUserDirectory } from '../hooks/use-users-query';
import './users-directory.css';

const tableScrollSelector = '.data-table-viewport, .users-page-rows';

export function UsersDirectory({ accountId, locale, expireSession, presenceTransport, canManageRoles = false, canOpenTeams = false, backgroundSearch, drawer }: { accountId: number; locale: Locale; expireSession: () => void; canManageRoles?: boolean; canOpenTeams?: boolean; presenceTransport?: RealtimeTransport; backgroundSearch?: URLSearchParams; drawer?: ReactNode }) {
  const t = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const { state: locationState, key: locationKey } = usePortalLocation();
  const [locationSearch, setSearch] = usePortalSearchParams();
  const search = backgroundSearch ?? locationSearch;
  const { q, status, page, sort, team_id, role } = usersQuery(search);
  const mode = search.get('view') === 'page' || (search.has('page') && !search.has('view')) ? 'page' : 'cursor';
  const pageSize = tablePageSizes.find((size) => String(size) === search.get('per_page')) ?? 25;
  const labels = directoryPagingCopy[locale];
  const [filtersOpen, setFiltersOpen] = useState(false);
  const hidden = useMemo(() => readDirectoryColumns(search), [search]);
  const background = Boolean(backgroundSearch);
  const initialInput = { accountId, background, q, text: q ?? '', composing: false };
  const [input, setInput] = useState(initialInput);
  const currentInput = input.accountId === accountId && input.background === background && input.q === q ? input : initialInput;
  if (currentInput !== input) setInput(currentInput);
  const { text: draft, composing } = currentInput;
  const pendingSearchTimer = useRef<number>(undefined);
  const nextQuery = usersQuery(new URLSearchParams({ q: draft })).q;
  const filtersId = useId();
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterControls = useRef<DirectoryFilterHandle>(null);
  const panel = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const restoredAt = useRef<string>(null);
  const pendingSort = useRef<{ column: DirectorySortColumn; sort: UsersQuery['sort']; scrollLeft: number }>(null);
  const filterCount = Number(status !== undefined) + Number(team_id !== undefined) + Number(role !== undefined);
  const directory = useUserDirectory(accountId, mode, { q, status, sort, team_id, role,
    ...(mode === 'page' ? { page, per_page: pageSize } : { pagination: 'cursor', per_page: 25 }),
  }, expireSession, presenceTransport);
  const { key, result, priorMeta } = directory;
  const restoreUserId: unknown = locationState?.focusDirectoryUser;
  useLayoutEffect(() => {
    if (backgroundSearch || typeof restoreUserId !== 'number' || !Number.isSafeInteger(restoreUserId) || !result || typeof result !== 'object' || restoredAt.current === locationKey) return;
    restoredAt.current = locationKey;
    if (document.activeElement !== document.body) return;
    panel.current?.querySelector<HTMLButtonElement>('[data-directory-user-action="' + restoreUserId + '"]')?.focus({ preventScroll: true });
  }, [backgroundSearch, locationKey, restoreUserId, result]);
  // A new sort reloads and remounts the results. Return keyboard focus only if it was lost.
  useLayoutEffect(() => {
    const pending = pendingSort.current;
    if (!pending || !result || pending.sort !== sort) return;
    pendingSort.current = null;
    const viewport = panel.current?.querySelector<HTMLElement>(tableScrollSelector);
    if (viewport) viewport.scrollLeft = pending.scrollLeft;
    if (document.activeElement !== document.body) return;
    const target = panel.current?.querySelector<HTMLButtonElement>(`[data-users-sort="${pending.column}"]`) ?? panel.current;
    target?.focus({ preventScroll: true });
  }, [result, sort]);
  const meta = typeof result === 'object' ? result.meta : undefined;
  const [resetOrigin, setResetOrigin] = useState<{ accountId: number; search: string; retainExport: boolean }>();
  const navigatedAwayFromResetOrigin = resetOrigin && resetOrigin.search !== search.toString();
  if (resetOrigin && (resetOrigin.accountId !== accountId || (navigatedAwayFromResetOrigin && result !== undefined))) {
    setResetOrigin(undefined);
  }
  // Preserve the action's footprint, not the old query's permissions or count.
  const retainExport = resetOrigin?.accountId === accountId && navigatedAwayFromResetOrigin &&
    result === undefined && resetOrigin.retainExport;
  const stats = meta?.stats ?? priorMeta?.stats;
  const number = new Intl.NumberFormat(locale);
  const teamLabel = team_id === undefined ? undefined : priorMeta?.teams?.find(({ id }) => id === team_id)?.name ?? ui.teams;
  const statusLabel = status === 'active' ? t.active : status === 'disabled' ? t.disabled : undefined;

  const roleLabel = role ? directoryRoleLabel(role, locale) : undefined;

  function applyDirectoryQuery(params: URLSearchParams, next: UsersQuery) {
    for (const name of Object.keys(next) as Array<keyof UsersQuery>) {
      const value = next[name];
      if (value === undefined || (name === 'page' && value === 1) || (name === 'sort' && value === 'name_asc')) params.delete(name);
      else params.set(name, String(value));
    }
    if (mode === 'page' && !params.has('page') && !params.has('view')) params.set('view', 'page');
  }
  function navigate(next: UsersQuery) {
    const params = new URLSearchParams(search);
    applyDirectoryQuery(params, next);
    writeDirectoryColumns(params, hidden);
    if (params.toString() !== search.toString()) setSearch(params);
  }
  function toggleColumn(id: OptionalDirectoryColumn) {
    if (background) return;
    const pending = filterControls.current?.takeDraft();
    setSearch((params) => {
      const next = new Set(readDirectoryColumns(params));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeDirectoryColumns(params, next);
      // Changing only columns preserves the current page and does not invalidate the data query.
      if (pending) applyDirectoryQuery(params, { ...pending, page: 1 });
      return params;
    });
  }
  function changeSort(column: DirectorySortColumn, next: DirectorySort) {
    const sort = next === 'name_asc' ? undefined : next;
    const scrollLeft = panel.current?.querySelector<HTMLElement>(tableScrollSelector)?.scrollLeft ?? 0;
    pendingSort.current = { column, sort, scrollLeft };
    navigate({ sort, page: 1 });
  }
  function removeFilter(filter: 'status' | 'team_id' | 'role') {
    navigate({ [filter]: undefined, page: 1 });
    panel.current?.focus({ preventScroll: true });
  }

  function resetSearchDraft() {
    window.clearTimeout(pendingSearchTimer.current);
    setInput({ ...currentInput, text: '', composing: false });
  }
  function applySearch(value: UsersQuery['q']) {
    window.clearTimeout(pendingSearchTimer.current);
    if (background || value === q) return;
    // If a filter interaction is still debouncing, commit both as one URL update.
    navigate({ ...filterControls.current?.takeDraft(), q: value, page: 1 });
  }
  const applyDebouncedSearch = useEffectEvent(applySearch);
  useEffect(() => {
    if (background || composing || nextQuery === q) return;
    const timer = window.setTimeout(() => applyDebouncedSearch(nextQuery), directoryDebounce);
    pendingSearchTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [background, composing, draft, nextQuery, q, accountId]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!composing) applySearch(nextQuery);
  }
  function beginReset() {
    setResetOrigin({ accountId, search: search.toString(), retainExport: meta?.can_export === true });
  }
  function resetEmptyResults() {
    beginReset();
    filterControls.current?.cancelDraft();
    resetSearchDraft();
    searchInput.current?.focus({ preventScroll: true });
    navigate({ q: undefined, team_id: undefined, status: undefined, role: undefined, page: 1 });
  }

  function clearFilters(keyboard: boolean) {
    beginReset();
    filterControls.current?.cancelDraft();
    navigate({ status: undefined, team_id: undefined, role: undefined, page: 1 });
    if (keyboard && !filterControls.current?.focusStatus()) filterTrigger.current?.focus({ preventScroll: true });
  }

  function reload() {
    directory.reload();
  }

  return <><div className="users-directory">
    <header className="users-directory-heading">
      <h1 className="ui-title">{t.title}</h1>
      <p>{ui.description}</p>
    </header>
    <DirectoryStats locale={locale} stats={stats} pending={result === undefined} />
    <div className="users-table-controls">
      <div className="users-toolbar">
        <form role="search" aria-label={t.title} onSubmit={submitSearch}>
          <InputGroup className="users-search">
            <SearchIcon size={17} aria-hidden="true" />
            <InputGroupInput ref={searchInput} aria-label={t.search} name="q" type="text" inputMode="search" enterKeyHint="search" placeholder={t.searchPlaceholder} value={draft}
              onChange={(event) => setInput({ ...currentInput, text: event.currentTarget.value })}
              onCompositionStart={() => {
                window.clearTimeout(pendingSearchTimer.current);
                setInput({ ...currentInput, composing: true });
              }}
              onCompositionEnd={(event) => setInput({ ...currentInput, text: event.currentTarget.value, composing: false })}
              onKeyDown={(event) => { if (event.key === 'Enter' && (composing || event.nativeEvent.isComposing)) event.preventDefault(); }}
              maxLength={maxSearchLength} />
            {(draft || q) && <InputGroupButton type="button" aria-label={labels.clearQuery}
              onMouseDown={(event) => {
                // The disappearing action must not take pointer focus for a frame.
                if (event.button === 0) event.preventDefault();
              }}
              onClick={(event) => {
                if (q) beginReset();
                resetSearchDraft();
                applySearch(undefined);
                const input = searchInput.current;
                // Restore keyboard position only when its focused clear control disappears.
                if (event.detail === 0 && document.activeElement === event.currentTarget) input?.focus({ preventScroll: true });
                // Some touch browsers leave the input focused when tapping a button.
                else if (input && document.activeElement === input) input.blur();
              }}><XIcon size={16} aria-hidden="true" /></InputGroupButton>}
          </InputGroup>
        </form>
        <Button ref={filterTrigger} type="button" variant="secondary" className="users-toolbar-action users-filter-trigger"
          aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen((value) => !value)}>
          <ListFilterIcon size={16} aria-hidden="true" />{ui.filters}
          {filterCount > 0 && <span className="users-count">{filterCount}</span>}
          <ChevronDownIcon size={14} aria-hidden="true" className="users-toolbar-chevron" />
        </Button>
        <DirectoryFilters ref={filterControls} open={filtersOpen} id={filtersId} locale={locale} query={{ status, sort, team_id, role }} teams={priorMeta?.teams}
          apply={navigate} close={() => { setFiltersOpen(false); filterTrigger.current?.focus({ preventScroll: true }); }} />
        <div className="users-toolbar-actions">
          {(meta?.can_export || retainExport) && <UsersExportMenu unavailable={!meta?.can_export} accountId={accountId} locale={locale} query={{ q, status, sort, team_id, role }}
            columns={directoryExportColumns(hidden)}
            total={meta?.total} expireSession={expireSession} />}
          <DirectoryColumnsMenu locale={locale} hidden={hidden} toggle={toggleColumn} />
        </div>
      </div>
      <div className={filterCount || q ? 'users-toolbar-summary' : 'sr-only'}>
        <span aria-live="polite" data-slot="directory-result-count">{meta ? ui.results(number.format(meta.total), meta.total) : ''}</span>
        {(statusLabel || teamLabel || roleLabel) && <Button type="button" variant="ghost" className="users-clear-filters users-clear-filters-compact" onClick={(event) => clearFilters(event.detail === 0)}>{ui.clearFilters}</Button>}
        {(statusLabel || teamLabel || roleLabel) && <div className="users-filter-chips" role="group" aria-label={ui.activeFilters}>
          {statusLabel && <Badge asChild variant="outline">
            <button type="button" aria-label={ui.removeFilter(statusLabel)} onClick={() => removeFilter('status')}>
              <span>{statusLabel}</span><XIcon aria-hidden="true" />
            </button>
          </Badge>}
          {teamLabel && <Badge asChild variant="outline">
            <button type="button" aria-label={ui.removeFilter(teamLabel)} onClick={() => removeFilter('team_id')}>
              <span>{teamLabel}</span><XIcon aria-hidden="true" />
            </button>
          </Badge>}
          {roleLabel && <Badge asChild variant="outline">
            <button type="button" aria-label={ui.removeFilter(roleLabel)} onClick={() => removeFilter('role')}>
              <span>{roleLabel}</span><XIcon aria-hidden="true" />
            </button>
          </Badge>}
          <Button type="button" variant="ghost" className="users-clear-filters users-clear-filters-wide" onClick={(event) => clearFilters(event.detail === 0)}>{ui.clearFilters}</Button>
        </div>}
      </div>
    </div>
    <section className="users-panel" ref={panel} tabIndex={-1} data-status-hidden={hidden.has('status') || undefined}>
      <DirectoryResults key={key} hiddenColumns={hidden} accountId={accountId} canManageRoles={canManageRoles} canOpenTeams={canOpenTeams} locale={locale} query={{ q, status, page, sort, team_id, role }} result={result} expireSession={expireSession}
        pendingPage={directory.pendingPage} coolingDown={directory.coolingDown}
        table={mode === 'cursor' ? { mode, state: directory.tail, loadMore: directory.loadMore, retryDisabled: directory.coolingDown,
          copy: { ...labels, retry: directory.restartRequired ? labels.restart : directory.coolingDown ? labels.waitToRetry : labels.retry } }
          : { mode, pageSize, changePageSize: (per_page) => navigate({ per_page, page: 1 }), loading: labels.loading, copy: {
            label: t.pages, range: ui.range, pageSize: ui.rowsPerPage, previous: t.previous, next: t.next, first: labels.first, last: labels.last,
            jump: labels.jump, count: (value) => labels.of + ' ' + value,
          } }}
        setQuery={navigate} resetEmptyResults={resetEmptyResults} changeSort={changeSort} reload={reload} statusChanged={directory.statusChanged} getPresence={(id) => directory.presence.get(id)} restoreDirectoryFocus={() => panel.current?.focus({ preventScroll: true })} />
    </section>
  </div>{drawer && <UserDirectoryPresenceContext value={directory.presence}>{drawer}</UserDirectoryPresenceContext>}</>;
}

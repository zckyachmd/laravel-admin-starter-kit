import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, Columns3Icon, DownloadIcon, EllipsisIcon, SearchIcon, ShieldIcon, XIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { DataTable, type DataColumn } from '@/components/data-table';
import { DataTableViewport } from '@/components/data-table-viewport';
import { TeamSectionHeading } from '../components/team-detail-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { roleAssignmentLabel, RoleAssignmentDialog } from '@/features/users/components/role-assignment';
import { usePortalSearchParams } from '@/lib/portal-routing';
import { ApiHttpError } from '@/lib/api/errors';
import { teamDirectoryCopy, teamIndexCopy, teamRosterCopy } from '@/locales/teams';
import { maxSearchLength, usersQuery } from '@/features/users/api/users-api';
import type { Locale } from '@/locales';
import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import { exportTeamUsersHref, listTeamUsers, type TeamDirectoryPage, type TeamRosterMember } from '../api/team-directory-api';
import { TeamAdmission } from '../components/team-admission';
import { TeamOwnershipControls, useTeamOwnership } from '../components/team-ownership';
import { TeamMemberAvatar } from '../components/team-member-avatar';
import { useTeamRosterPresence } from '../hooks/use-team-roster-presence';
import '@/features/users/pages/users-directory.css';
import './team-directory.css';

type RosterSort = 'name_asc' | 'name_desc' | 'status_asc' | 'status_desc' | 'role_asc' | 'role_desc';
type RosterRole = 'owner' | 'admin' | 'member';
type RosterStatus = 'active' | 'disabled' | 'setup';
const roleChoices = ['owner', 'admin', 'member'] as const;
const statusChoices = ['active', 'disabled', 'setup'] as const;
const rosterSorts = ['name_asc', 'name_desc', 'status_asc', 'status_desc', 'role_asc', 'role_desc'] as const;
function choice<T extends string>(values: readonly T[], raw: string | null): T | undefined {
  return values.find((value) => value === raw);
}

type Roster = { key: string; teamId: string; rows: TeamRosterMember[]; meta: TeamDirectoryPage['meta']; page: number };
type Fault = { key: string; append: boolean };
const perPage = 25;

export function TeamDirectory({ accountId, teamId, teamName, locale, expireSession, readOnly = false, presenceTransport }: {
  accountId: string; teamId: string; teamName?: string; locale: Locale; expireSession: () => void; readOnly?: boolean; presenceTransport?: RealtimeTransport;
}) {
  const t = teamDirectoryCopy[locale];
  const index = teamIndexCopy[locale];
  const copy = teamRosterCopy[locale];
  const expire = useEffectEvent(expireSession);
  const [search, setSearch] = usePortalSearchParams();
  const { q, page } = usersQuery(search);
  const status = readOnly ? undefined : choice(statusChoices, search.get('rosterStatus'));
  const role = readOnly ? undefined : choice(roleChoices, search.get('rosterRole'));
  const parsedSort = choice(rosterSorts, search.get('rosterSort')) ?? 'name_asc';
  const sort = readOnly && !parsedSort.startsWith('name_') ? 'name_asc' : parsedSort;
  const hidden = search.get('rosterHidden')?.split(',') ?? [];
  const directoryQuery = { q, status, role, sort };
  const [draft, setDraft] = useState(q ?? '');
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([teamId, q, status, role, sort, page, revision]);
  const [roster, setRoster] = useState<Roster>();
  const [fault, setFault] = useState<Fault>();
  const [assigning, setAssigning] = useState<TeamRosterMember>();
  const append = useRef<AbortController>(null);
  const [appending, setAppending] = useState<string>();
  const actionAnchor = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const active = roster?.key === key ? roster : undefined;
  const capabilities = roster?.teamId === teamId ? roster.meta : undefined;
  const memberDetails = !readOnly && capabilities?.can_filter_member_details === true;
  const failed = fault?.key === key ? fault : undefined;
  const { ownership, setOwnership, reloadOwnership } = useTeamOwnership(teamId, readOnly, expireSession);
  const presenceStore = useTeamRosterPresence({ teamId, accountId, readOnly, channel: active?.meta.realtime_presence_channel, transport: presenceTransport, expireSession });
  const canManageAccess = !readOnly && active?.meta.can_manage_access === true;
  const refresh = () => setRevision((value) => value + 1);
  const roleLabels: Record<RosterRole, string> = { owner: index.owner, admin: t.teamAdmin, member: copy.member };
  const statusLabels: Record<RosterStatus, string> = { active: copy.active, disabled: copy.disabled, setup: copy.setup };
  const controls = { ownership, setOwnership, reloadOwnership, teamId, accountId, teamName, locale, expireSession, refresh };

  function setFilter(keyName: 'rosterRole' | 'rosterStatus' | 'rosterSort', value: string) {
    setSearch((raw) => {
      const params = new URLSearchParams(raw);
      if (value) params.set(keyName, value); else params.delete(keyName);
      params.delete('page');
      return params;
    }, { replace: true });
  }

  function toggleColumn(column: 'status' | 'role', visible: boolean) {
    setSearch((raw) => {
      const params = new URLSearchParams(raw);
      const previous = (params.get('rosterHidden')?.split(',') ?? []).filter((key) => key === 'status' || key === 'role');
      const next = visible ? previous.filter((key) => key !== column) : [...new Set([...previous, column])];
      if (next.length) params.set('rosterHidden', next.join(',')); else params.delete('rosterHidden');
      if (!visible && params.get('rosterSort')?.startsWith(column + '_')) { params.delete('rosterSort'); params.delete('page'); }
      return params;
    }, { replace: true });
  }

  function sortable(column: 'name' | 'status' | 'role', label: string): Pick<DataColumn<TeamRosterMember>, 'label' | 'sort'> {
    const current = sort.startsWith(column + '_');
    const descending = current && sort.endsWith('_desc');
    const next: RosterSort = `${column}_${current && !descending ? 'desc' : 'asc'}`;
    const Icon = current ? descending ? ArrowDownIcon : ArrowUpIcon : ArrowUpDownIcon;
    const button = <Button variant="ghost" className="users-sort-trigger" aria-label={index.sort(label, next.endsWith('_desc'))}
      onClick={() => setFilter('rosterSort', next)}>{label}<Icon size={14} aria-hidden="true" /></Button>;
    return { sort: current ? descending ? 'descending' : 'ascending' : undefined,
      label: column === 'name' && memberDetails ? <><span className="team-roster-wide-sort">{button}</span>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="users-sort-trigger team-roster-compact-sort" aria-label={copy.sort}>
          {label}<ArrowUpDownIcon size={14} aria-hidden="true" />
        </Button></DropdownMenuTrigger><DropdownMenuContent align="start">
          {rosterSorts.map((value) => <DropdownMenuItem key={value} onSelect={() => setFilter('rosterSort', value)}>
            {index.sort(value.startsWith('role_') ? copy.role : value.startsWith('status_') ? copy.status : t.name, value.endsWith('_desc'))}
          </DropdownMenuItem>)}
        </DropdownMenuContent></DropdownMenu></> : button };
  }

  function updateQuery(nextSearch: string | undefined, nextPage: number, replace = false) {
    setSearch((raw) => {
      const params = new URLSearchParams(raw);
      if (nextSearch) params.set('q', nextSearch); else params.delete('q');
      if (nextPage > 1) params.set('page', String(nextPage)); else params.delete('page');
      return params;
    }, { replace });
  }

  const correctPage = useEffectEvent((nextPage: number, expected: string) => {
    if (key === expected) updateQuery(q, nextPage, true);
  });
  const commitSearch = useEffectEvent((value: string) => updateQuery(usersQuery(new URLSearchParams({ q: value })).q, 1, true));
  useEffect(() => { setDraft(q ?? ''); }, [q]);
  useEffect(() => {
    const value = draft.trim();
    if (value === (q ?? '')) return;
    const timeout = setTimeout(() => commitSearch(value), 260);
    return () => clearTimeout(timeout);
  }, [draft, q]);

  useEffect(() => {
    const controller = new AbortController();
    listTeamUsers(teamId, { q, status, role, sort, page, per_page: perPage }, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      if (page > data.meta.last_page) {
        correctPage(Math.max(1, data.meta.last_page), key);
        return;
      }
      setRoster({ key, teamId, rows: data.data, meta: data.meta, page: data.meta.current_page });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      setFault({ key, append: false });
    });
    return () => { controller.abort(); append.current?.abort(); append.current = null; };
  }, [page, q, status, role, sort, key, teamId]);

  async function loadMore() {
    if (!active || append.current || active.page >= active.meta.last_page) return;
    const request = new AbortController();
    append.current = request;
    setAppending(key);
    setFault(undefined);
    try {
      const data = await listTeamUsers(teamId, { ...directoryQuery, page: active.page + 1, per_page: perPage }, request.signal);
      if (request.signal.aborted) return;
      setRoster((previous) => {
        if (!previous || previous.key !== key) return previous;
        const unique = new Set(previous.rows.map(({ id }) => id));
        return { ...previous, rows: [...previous.rows, ...data.data.filter(({ id }) => !unique.has(id))], meta: data.meta, page: data.meta.current_page };
      });
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expireSession();
      setFault({ key, append: true });
    } finally {
      if (append.current === request) append.current = null;
      if (!request.signal.aborted) setAppending(undefined);
    }
  }

  function restoreActions() {
    const button = actionAnchor.current;
    (button?.isConnected ? button : searchRef.current)?.focus({ preventScroll: true });
  }

  const displayRows = active?.rows ?? [];
  const columns: DataColumn<TeamRosterMember>[] = [
    { id: 'name', scope: 'row', ...sortable('name', t.name), render: (member) => <span className="users-identity">
      <TeamMemberAvatar member={member} locale={locale} store={presenceStore} />
      <span className="users-identity-label"><span className="team-roster-name"><strong className="users-table-text" title={member.name}>{member.name}</strong>
        {!hidden.includes('role') && member.is_owner === true && <Badge className="team-roster-mobile-role" variant="outline">{index.owner}</Badge>}
        {!hidden.includes('role') && member.is_owner !== true && member.is_team_admin === true && <Badge className="team-roster-mobile-role" variant="outline">{t.teamAdmin}</Badge>}</span>
        <span className="users-identity-meta"><span className="users-table-text" title={member.email}>{member.email}</span></span>
      </span>
    </span> },
    ...(memberDetails && !hidden.includes('status') ? [{ id: 'status', ...sortable('status', copy.status), render: (member: TeamRosterMember) => member.account_status &&
      <Badge variant={member.account_status === 'disabled' ? 'destructive' : member.account_status === 'setup' ? 'secondary' : 'outline'}
        className="users-status" data-status={member.account_status}>{statusLabels[member.account_status]}</Badge> }] : []),
    ...(memberDetails && !hidden.includes('role') ? [{ id: 'roles', hideOnCompact: true, ...sortable('role', copy.role), render: (member: TeamRosterMember) =>
      roleLabels[member.is_owner ? 'owner' : member.is_team_admin ? 'admin' : 'member'] }] : []),
    ...(canManageAccess ? [{ id: 'actions', label: <span className="sr-only">{t.actions}</span>, render: (member: TeamRosterMember) => member.is_owner !== true && ownership?.owner?.id !== member.id
      ? <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" className="users-row-menu" aria-label={index.actions(member.name)}
          onPointerDown={(event) => { actionAnchor.current = event.currentTarget; }}
          onKeyDown={(event) => { actionAnchor.current = event.currentTarget; }}>
          <EllipsisIcon size={18} aria-hidden="true"/>
        </Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem className="team-roster-action" onSelect={() => setAssigning(member)}>
          <ShieldIcon size={16} aria-hidden="true" />{roleAssignmentLabel[locale]}
        </DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu> : null }] : []),
  ];
  const initialLoading = !active && !failed;
  const skeletons: DataColumn<{ id: number }>[] = columns.map(({ id, label, scope, hideOnCompact }) =>
    ({ id, label, scope, hideOnCompact, render: () => <Skeleton /> }));

  return <div className="users-directory team-roster">
    <TeamSectionHeading title={t.membersSection} description={readOnly ? t.rosterDescription : t.description}
      actions={!readOnly && ownership?.can_start && !ownership.pending &&
        <TeamOwnershipControls {...controls} surface="actions" />} />
    {!readOnly && ownership?.pending && <TeamOwnershipControls {...controls} surface="pending" />}
    <div className="team-roster-toolbar">
      <div className="team-roster-queries">
        <form role="search" onSubmit={(event) => { event.preventDefault(); updateQuery(usersQuery(new URLSearchParams({ q: draft })).q, 1, true); }}>
          <InputGroup className="users-search"><SearchIcon aria-hidden="true"/>
            <InputGroupInput ref={searchRef} type="search" maxLength={maxSearchLength} value={draft}
              aria-label={copy.search} placeholder={copy.search} onChange={(event) => setDraft(event.currentTarget.value)}/>
            {draft && <InputGroupButton aria-label={index.clearSearch} onClick={() => { setDraft(''); updateQuery(undefined, 1, true); }}>
              <XIcon aria-hidden="true"/>
            </InputGroupButton>}
          </InputGroup>
        </form>
        {memberDetails && <div className="team-roster-filters">
          <select aria-label={copy.role} className="ui-input" value={role ?? ''} onChange={(event) => setFilter('rosterRole', event.currentTarget.value)}>
            <option value="">{copy.role}</option>{roleChoices.map((value) => <option value={value} key={value}>{roleLabels[value]}</option>)}
          </select>
          <select aria-label={copy.status} className="ui-input" value={status ?? ''} onChange={(event) => setFilter('rosterStatus', event.currentTarget.value)}>
            <option value="">{copy.status}</option>{statusChoices.map((value) => <option value={value} key={value}>{statusLabels[value]}</option>)}
          </select>
        </div>}
      </div>
      {!readOnly && <div className="team-roster-toolbar-actions">
        <TeamAdmission team={teamId} {...{ teamName, accountId, locale, expireSession }} refreshMembers={refresh} />
        {capabilities?.can_export === true && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="secondary" className="users-toolbar-action">
            <DownloadIcon size={16} aria-hidden="true" />{copy.export}
          </Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild><a href={exportTeamUsersHref(teamId, directoryQuery, 'csv')}>{copy.csv}</a></DropdownMenuItem>
            {capabilities.can_export_xlsx === true && <DropdownMenuItem asChild><a href={exportTeamUsersHref(teamId, directoryQuery, 'xlsx')}>{copy.xlsx}</a></DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
        {memberDetails && <DropdownMenu>
          <TooltipProvider><Tooltip><DropdownMenuTrigger asChild><TooltipTrigger asChild>
            <Button variant="secondary" className="users-toolbar-action team-roster-columns" aria-label={copy.columns}>
              <Columns3Icon size={16} aria-hidden="true" /><span>{copy.columns}</span>
            </Button>
          </TooltipTrigger></DropdownMenuTrigger><TooltipContent>{copy.columns}</TooltipContent></Tooltip></TooltipProvider>
          <DropdownMenuContent align="end">
            <DropdownMenuCheckboxItem checked={!hidden.includes('status')} onCheckedChange={(checked) => toggleColumn('status', checked)}>{copy.status}</DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={!hidden.includes('role')} onCheckedChange={(checked) => toggleColumn('role', checked)}>{copy.role}</DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>}
    </div>
    <section className="users-panel team-roster-panel" aria-label={t.title} aria-busy={initialLoading}>
      {initialLoading ? <><span role="status" className="sr-only">{t.waiting}</span>
        <div inert aria-hidden="true" className="users-table-skeleton users-page-rows">
          <DataTable label={t.title} columns={skeletons} rows={[1, 2, 3, 4].map((id) => ({ id }))} rowId={(row) => row.id}/>
        </div></>
        : failed && !active ? <div className="users-table-feedback">
          <Alert variant="warning"><AlertDescription>{t.unavailable}</AlertDescription></Alert>
          <Button variant="secondary" onClick={() => { setFault(undefined); refresh(); }}>{t.retry}</Button>
        </div> : displayRows.length === 0 ? <div className="team-roster-empty">
          <p role="status">{q || role || status ? t.empty : t.noMembers}</p>
          {(q || role || status) && <Button variant="secondary" onClick={() => {
            setDraft('');
            setSearch((raw) => { const params = new URLSearchParams(raw);
              for (const keyName of ['q', 'page', 'rosterRole', 'rosterStatus']) params.delete(keyName);
              return params; }, { replace: true });
          }}>{copy.clearFilters}</Button>}
        </div> : active && <TooltipProvider>
          <DataTableViewport label={t.title} resetKey={key} copy={{ more: t.next, loading: t.waiting, retry: t.retry, end: t.end }}
            state={appending === key ? 'loading' : failed?.append ? 'failed' : active.page >= active.meta.last_page ? 'end' : 'ready'}
            loadMore={() => void loadMore()}>
            <DataTable label={t.title} columns={columns} rows={displayRows} rowId={(member) => member.id} />
          </DataTableViewport>
        </TooltipProvider>}
    </section>
    {!readOnly && canManageAccess && assigning && <RoleAssignmentDialog accountId={accountId} teamId={teamId} teamName={teamName} user={assigning}
      locale={locale} expireSession={expireSession} close={() => { setAssigning(undefined); requestAnimationFrame(restoreActions); }} />}
  </div>;
}

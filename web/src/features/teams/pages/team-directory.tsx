import { DownloadIcon, EllipsisIcon, SearchIcon, ShieldIcon, XIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { DataTable, type DataColumn } from '@/components/data-table';
import { DataTableViewport } from '@/components/data-table-viewport';
import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { TooltipProvider } from '@/components/ui/tooltip';
import { roleAssignmentLabel, RoleAssignmentDialog } from '@/features/users/components/role-assignment';
import { usePortalSearchParams } from '@/lib/portal-routing';
import { ApiHttpError } from '@/lib/api/errors';
import { teamDirectoryCopy, teamIndexCopy } from '@/locales/teams';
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

type Roster = { key: string; rows: TeamRosterMember[]; meta: TeamDirectoryPage['meta']; page: number };
type Fault = { key: string; append: boolean };
const perPage = 25;

export function TeamDirectory({ accountId, teamId, teamName, locale, expireSession, readOnly = false, presenceTransport, sectionLinks }: {
  accountId: string; teamId: string; teamName?: string; locale: Locale; expireSession: () => void; readOnly?: boolean; presenceTransport?: RealtimeTransport; sectionLinks?: ReactNode;
}) {
  const t = teamDirectoryCopy[locale];
  const index = teamIndexCopy[locale];
  const expire = useEffectEvent(expireSession);
  const [search, setSearch] = usePortalSearchParams();
  const { q, page } = usersQuery(search);
  const [draft, setDraft] = useState(q ?? '');
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([teamId, q, page, revision]);
  const [roster, setRoster] = useState<Roster>();
  const [fault, setFault] = useState<Fault>();
  const [assigning, setAssigning] = useState<TeamRosterMember>();
  const append = useRef<AbortController>(null);
  const [appending, setAppending] = useState<string>();
  const actionAnchor = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const active = roster?.key === key ? roster : undefined;
  const failed = fault?.key === key ? fault : undefined;
  const { ownership, setOwnership, reloadOwnership } = useTeamOwnership(teamId, readOnly, expireSession);
  const presenceStore = useTeamRosterPresence({ teamId, accountId, readOnly, channel: active?.meta.realtime_presence_channel, transport: presenceTransport, expireSession });
  const canManageAccess = !readOnly && active?.meta.can_manage_access === true;
  const refresh = () => setRevision((value) => value + 1);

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
    listTeamUsers(teamId, { q, page, per_page: perPage }, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      if (page > data.meta.last_page) {
        correctPage(Math.max(1, data.meta.last_page), key);
        return;
      }
      setRoster({ key, rows: data.data, meta: data.meta, page: data.meta.current_page });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      setFault({ key, append: false });
    });
    return () => { controller.abort(); append.current?.abort(); append.current = null; };
  }, [page, q, key, teamId]);

  async function loadMore() {
    if (!active || append.current || active.page >= active.meta.last_page) return;
    const request = new AbortController();
    append.current = request;
    setAppending(key);
    setFault(undefined);
    try {
      const data = await listTeamUsers(teamId, { q, page: active.page + 1, per_page: perPage }, request.signal);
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
    { id: 'name', scope: 'row', label: t.name, render: (member) => <span className="users-identity">
      <TeamMemberAvatar member={member} locale={locale} store={presenceStore} />
      <span className="users-identity-label"><span className="team-roster-name"><strong className="users-table-text" title={member.name}>{member.name}</strong>
        {!readOnly && member.is_owner === true && <Badge variant="outline">{index.owner}</Badge>}
        {!readOnly && member.is_team_admin === true && <Badge variant="outline">{t.teamAdmin}</Badge>}</span>
        <span className="users-identity-meta"><span className="users-table-text" title={member.email}>{member.email}</span></span>
      </span>
    </span> },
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
    <PageHeading title={teamName ? `${t.title} · ${teamName}` : t.title} description={t.description} actions={!readOnly && ownership &&
      <TeamOwnershipControls {...{ ownership, setOwnership, reloadOwnership, teamId, accountId, teamName, locale, expireSession, refresh }} />} />
    {sectionLinks}
    {readOnly && <p className="team-roster-access"><Badge variant="outline">{t.readOnly}</Badge></p>}
    <div className="users-toolbar team-roster-toolbar">
      <form role="search" onSubmit={(event) => { event.preventDefault(); updateQuery(usersQuery(new URLSearchParams({ q: draft })).q, 1, true); }}>
        <InputGroup className="users-search"><SearchIcon aria-hidden="true"/>
          <InputGroupInput ref={searchRef} type="search" maxLength={maxSearchLength} value={draft}
            aria-label={t.search} placeholder={t.search} onChange={(event) => setDraft(event.currentTarget.value)}/>
          {draft && <InputGroupButton aria-label={index.clearSearch} onClick={() => { setDraft(''); updateQuery(undefined, 1, true); }}>
            <XIcon aria-hidden="true"/>
          </InputGroupButton>}
        </InputGroup>
      </form>
      {!readOnly && <div className="users-toolbar-actions">
        <TeamAdmission team={teamId} {...{ teamName, accountId, locale, expireSession }} refreshMembers={refresh} />
        {active?.meta.can_export === true && <a className="ui-button-secondary users-toolbar-action" href={exportTeamUsersHref(teamId, q)}>
          <DownloadIcon size={16} aria-hidden="true"/>{t.export}
        </a>}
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
          <p role="status">{q ? t.empty : t.noMembers}</p>
          {q && <Button variant="secondary" onClick={() => { setDraft(''); updateQuery(undefined, 1, true); }}>{index.clearSearch}</Button>}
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

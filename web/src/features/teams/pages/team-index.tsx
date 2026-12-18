import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, InfoIcon, ListFilterIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { workspacePaths } from '@/app/portal-paths';
import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { TooltipProvider } from '@/components/ui/tooltip';
import { StatusInfo } from '@/features/users/components/directory-stats';
import type { Identity, IdentityPatch } from '@/features/auth';
import { ApiHttpError } from '@/lib/api/errors';
import { usePortalLocation, usePortalNavigate, usePortalSearchParams } from '@/lib/portal-routing';
import type { Locale } from '@/locales';
import { teamIndexCopy } from '@/locales/teams';
import { listTeams, type IndexTeam, type TeamsPage } from '../api/team-index-api';
import { selectActiveTeam } from '../api/team-session-api';
import { CreateTeamDialog } from '../components/create-team-dialog';
import { TeamIndexTable, type TeamDestination } from '../components/team-index-table';
import { readTeamIndexQuery, teamIndexMaxSearch, teamIndexSearch, type TeamIndexQuery, type TeamIndexStatus } from '../lib/team-index-query';
import '@/features/users/pages/users-directory.css';
import './team-index.css';

export function TeamIndex({ identity, locale, controlsDisabled, updateIdentity, expireSession }: {
  identity: Identity; locale: Locale; controlsDisabled: boolean; updateIdentity: (patch: IdentityPatch) => void; expireSession: () => void;
}) {
  const t = teamIndexCopy[locale];
  const format = new Intl.NumberFormat(locale);
  const [search, setSearch] = usePortalSearchParams();
  const location = usePortalLocation();
  const navigate = usePortalNavigate();
  const { q, status, sort, page } = readTeamIndexQuery(search);
  const [draft, setDraft] = useState(q ?? '');
  const [openHint, setOpenHint] = useState<TeamIndexStatus>();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; page?: TeamsPage; error?: number }>();
  const [previous, setPrevious] = useState<TeamsPage>();
  const [create, setCreate] = useState(false);
  const [opening, setOpening] = useState(false);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const switchRequest = useRef<AbortController>(null);
  const requested = useRef<string | undefined>(undefined);
  const key = JSON.stringify([q, status, sort, page, revision]);
  const current = result?.key === key ? result : undefined;
  const data = current?.page ?? (!current ? previous : undefined);
  const summary = data?.meta.summary;
  const canCreate = data?.meta.can_create === true;

  const expire = useEffectEvent(expireSession);
  const correctPage = useEffectEvent((number: number, finished: string) => {
    if (key === finished) setSearch((raw) => teamIndexSearch(raw, { ...readTeamIndexQuery(raw), page: number }), { replace: true });
  });
  useEffect(() => {
    const controller = new AbortController();
    listTeams({ q, status, sort, page }, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      if (page && page > next.meta.last_page) {
        correctPage(Math.max(1, next.meta.last_page), key);
        return;
      }
      setResult({ key, page: next });
      setPrevious(next);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      setResult({ key, error: error instanceof ApiHttpError ? error.status : 0 });
    });
    return () => controller.abort();
  }, [q, status, sort, page, key]);

  useEffect(() => { setDraft(q ?? ''); }, [q]);
  useEffect(() => () => switchRequest.current?.abort(), []);

  function patchQuery(patch: TeamIndexQuery, replace = false) {
    setSearch((raw) => {
      const currentQuery = readTeamIndexQuery(raw);
      return teamIndexSearch(raw, { ...currentQuery, ...patch });
    }, { replace });
  }

  const commitSearch = useEffectEvent((value: string) => patchQuery({ q: value || undefined, page: undefined }, true));
  useEffect(() => {
    const value = draft.trim();
    if (value === (q ?? '')) return;
    const timeout = setTimeout(() => commitSearch(value), 260);
    return () => clearTimeout(timeout);
  }, [draft, q]);

  function clearFilters() {
    setDraft('');
    patchQuery({ q: undefined, status: undefined, page: undefined });
  }

  function access(team: IndexTeam) {
    const choice = team.status === 'active' ? identity.teams?.find((candidate) => candidate.id === team.id) : undefined;
    const member = choice != null && choice.read_only !== true;
    return { canOpen: !!choice, activity: member && identity.navigation?.activity === true, audit: member && identity.navigation?.audit_trail === true };
  }

  const language = search.get('lang');
  const href = (team: IndexTeam) => {
    const params = new URLSearchParams({ team: team.id });
    if (language) params.set('lang', language);
    return `${location.pathname}?${params.toString()}`;
  };

  async function openTeam(teamId: string, destination: TeamDestination) {
    if (controlsDisabled || switchRequest.current || !identity.teams?.some((choice) => choice.id === teamId)) return;
    const controller = new AbortController();
    switchRequest.current = controller;
    setOpening(true);
    try {
      const selected = await selectActiveTeam(teamId, identity.id, controller.signal);
      if (controller.signal.aborted) return;
      const readOnly = selected.active_team_read_only === true;
      const path = !readOnly && destination === 'activity' && selected.navigation?.activity === true ? workspacePaths.activity
        : !readOnly && destination === 'audit' && selected.navigation?.audit_trail === true ? workspacePaths.auditTrail : workspacePaths.teams;
      updateIdentity({ active_team_id: selected.active_team_id, active_team_name: selected.active_team_name,
        active_team_read_only: selected.active_team_read_only, navigation: selected.navigation });
      void navigate({ pathname: path, search: language ? new URLSearchParams({ lang: language }).toString() : undefined }, { replace: search.has('team') });
      if (destination !== 'members' && path === workspacePaths.teams) toast.error(t.openFailed);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiHttpError && [401, 409].includes(cause.status)) expireSession();
      else toast.error(t.openFailed);
      if (search.has('team')) setSearch((params) => { params.delete('team'); return params; }, { replace: true });
    } finally {
      if (switchRequest.current === controller) switchRequest.current = null;
      if (!controller.signal.aborted) setOpening(false);
    }
  }

  const openLinkedTeam = useEffectEvent((teamId: string) => {
    if (requested.current === teamId && switchRequest.current && !switchRequest.current.signal.aborted) return;
    if (switchRequest.current?.signal.aborted) switchRequest.current = null;
    requested.current = teamId;
    if (identity.teams?.some((choice) => choice.id === teamId)) void openTeam(teamId, 'members');
    else setSearch((params) => { params.delete('team'); return params; }, { replace: true });
  });
  const linkedTeam = search.get('team');
  useEffect(() => {
    if (linkedTeam && !controlsDisabled) openLinkedTeam(linkedTeam);
    if (!linkedTeam) requested.current = undefined;
  }, [linkedTeam, controlsDisabled]);

  function created(team: IndexTeam) {
    const choices = identity.teams ?? [];
    if (!choices.some((choice) => choice.id === team.id)) updateIdentity({ teams: [...choices, { id: team.id, name: team.name }] });
    setCreate(false);
    setRevision((next) => next + 1);
    clearFilters();
    toast.success(t.created);
  }

  const statusLabel = (chosen?: TeamIndexStatus) => chosen === 'active' ? t.active : chosen === 'archived' ? t.archived : t.status;
  return <div className="users-directory teams-index">
    <PageHeading title={t.title} description={t.description}
      actions={canCreate && <Button ref={createTrigger} disabled={controlsDisabled || opening} onClick={() => setCreate(true)}>
        <PlusIcon size={16} aria-hidden="true" />{t.create}
      </Button>} />
    {summary && <TooltipProvider><dl className="teams-index-stats">
      <div><dt>{t.total}</dt><dd>{format.format(summary.active + summary.archived)}</dd></div>
      {(['active', 'archived'] as const).map((kind) => <div key={kind}>
        <dt><span className="users-metric-label"><span>{t[kind]}</span><span className="users-metric-info-anchor">
          <InfoIcon className="users-metric-info-icon" size={14} aria-hidden="true"/>
          <StatusInfo name={t.metricInfo(t[kind])} description={t[kind === 'active' ? 'activeMetricHint' : 'archivedMetricHint']}
            open={openHint === kind} anotherOpen={openHint !== undefined && openHint !== kind}
            onOpenChange={(open) => setOpenHint((current) => open ? kind : current === kind ? undefined : current)} />
        </span></span></dt>
        <dd>{format.format(summary[kind])}</dd>
      </div>)}
    </dl></TooltipProvider>}
    {!summary && !current && <div className="teams-index-stats" aria-hidden="true">{[0, 1, 2].map((index) => <div key={index}><Skeleton className="block h-9" /></div>)}</div>}
    <div className="users-toolbar">
      <form role="search" onSubmit={(event) => { event.preventDefault(); patchQuery({ q: draft.trim() || undefined, page: undefined }, true); }}>
        <InputGroup className="users-search">
          <SearchIcon aria-hidden="true" />
          <InputGroupInput ref={searchInput} aria-label={t.search} placeholder={t.search} value={draft} maxLength={teamIndexMaxSearch}
            onChange={(event) => setDraft(event.currentTarget.value)} />
          {draft && <InputGroupButton aria-label={t.clearSearch} onClick={() => {
            setDraft(''); patchQuery({ q: undefined, page: undefined }, true);
          }}><XIcon aria-hidden="true" /></InputGroupButton>}
        </InputGroup>
      </form>
      <div className="users-toolbar-actions">
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="secondary" className="users-toolbar-action" aria-label={t.status}>
          <ListFilterIcon aria-hidden="true" />{statusLabel(status)}<ChevronDownIcon className="users-toolbar-chevron" aria-hidden="true" />
        </Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => patchQuery({ status: undefined, page: undefined })}>{t.allStatuses}</DropdownMenuItem>
          {(['active', 'archived'] as const).map((choice) => <DropdownMenuItem key={choice}
            onSelect={() => patchQuery({ status: choice, page: undefined })}>{statusLabel(choice)}</DropdownMenuItem>)}
        </DropdownMenuContent></DropdownMenu>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="secondary" className="users-toolbar-action teams-index-compact-owner-sort">
          {t.sortOwner}<ChevronDownIcon className="users-toolbar-chevron" aria-hidden="true" />
        </Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => patchQuery({ sort: 'owner_asc', page: undefined })}><ArrowUpIcon size={16} aria-hidden="true" />{t.sort(t.owner, false)}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => patchQuery({ sort: 'owner_desc', page: undefined })}><ArrowDownIcon size={16} aria-hidden="true" />{t.sort(t.owner, true)}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
      </div>
    </div>
    <section className="users-panel teams-index-panel" aria-busy={!current || opening} aria-label={t.title}>
      {current?.error !== undefined ? <div className="teams-index-feedback">
        <Alert variant="warning"><AlertDescription>{current.error === 403 ? t.denied : t.unavailable}</AlertDescription></Alert>
        {current.error !== 403 && <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>{t.retry}</Button>}
      </div> : current?.page && !data?.data.length ? <div className="teams-index-feedback">
        <p role="status">{q || status ? t.noMatches : t.empty}</p>
        {(q || status) && <Button variant="secondary" onClick={clearFilters}>{t.clearFilters}</Button>}
      </div> : <>
        {!current && <span role="status" className="sr-only">{t.loading}</span>}
        <div className="users-page-rows"><TeamIndexTable rows={data?.data ?? []} loading={!current || opening} sort={sort} locale={locale}
          access={access} link={href} open={(team, destination) => void openTeam(team.id, destination)}
          changeSort={(choice) => patchQuery({ sort: choice, page: undefined })} /></div>
        {data && data.meta.last_page > 1 && <nav className="teams-index-pager" aria-label={t.page(format.format(data.meta.current_page), format.format(data.meta.last_page))}>
          <Button variant="ghost" aria-label={t.previous} disabled={!current || data.meta.current_page === 1}
            onClick={() => patchQuery({ page: data.meta.current_page - 1 })}><ChevronLeftIcon aria-hidden="true" size={17} /></Button>
          <span>{t.page(format.format(data.meta.current_page), format.format(data.meta.last_page))}</span>
          <Button variant="ghost" aria-label={t.next} disabled={!current || data.meta.current_page === data.meta.last_page}
            onClick={() => patchQuery({ page: data.meta.current_page + 1 })}><ChevronRightIcon aria-hidden="true" size={17} /></Button>
        </nav>}
      </>}
    </section>
    {create && canCreate && <CreateTeamDialog accountId={identity.id} locale={locale} created={created} expireSession={expireSession}
      restoreFocus={() => (createTrigger.current ?? searchInput.current)?.focus({ preventScroll: true })} close={() => setCreate(false)} />}
  </div>;
}

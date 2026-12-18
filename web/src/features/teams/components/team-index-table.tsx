import { ActivityIcon, ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ClipboardListIcon, EllipsisIcon, Link2Icon, NetworkIcon, UserRoundPlusIcon } from 'lucide-react';
import { cloneElement, useEffect, useState, type ComponentProps, type ReactElement } from 'react';
import { DataTable, type DataColumn } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DirectoryRowContext, DirectoryRowDropdown, DirectoryRowMenu } from '@/features/users/components/directory-row-menu';
import { toast } from 'sonner';
import { ApiHttpError } from '@/lib/api/errors';
import { readTeamWorkspaceNavigation, type ScopedTeamNavigation } from '../api/team-workspace-navigation-api';
import type { TeamDestination } from '../lib/team-workspace-links';
import { teamIndexCopy } from '@/locales/teams';
import type { Locale } from '@/locales';
import type { IndexTeam } from '../api/team-index-api';
import { teamIndexSortHeader, type TeamIndexColumn, type TeamIndexSort } from '../lib/team-index-query';

export type TeamAccess = { canOpen: boolean; canCheckShortcuts: boolean };
type Menu = { id: string; anchor: HTMLButtonElement; kind: 'dropdown' | 'context' };
const controls = 'a,button,input,select,textarea,label,summary,[contenteditable],[role=button],[role=link]';

export function TeamIndexTable({ rows, loading, sort, changeSort, access, open, link, locale, expireSession }: {
  rows: readonly IndexTeam[]; loading: boolean; sort?: TeamIndexSort;
  changeSort: (sort: TeamIndexSort) => void; access: (team: IndexTeam) => TeamAccess;
  open: (team: IndexTeam, destination: TeamDestination) => void; link: (team: IndexTeam) => string;
  locale: Locale; expireSession: () => void;
}) {
  const t = teamIndexCopy[locale];
  const number = new Intl.NumberFormat(locale);
  const [menu, setMenu] = useState<Menu>();
  const [navigation, setNavigation] = useState<{ choice: Menu; data: ScopedTeamNavigation }>();
  const selectedRow = menu && rows.find((row) => row.id === menu.id);
  const canFetch = Boolean(selectedRow && access(selectedRow).canCheckShortcuts);

  useEffect(() => {
    if (!menu || loading || !canFetch) return;
    const controller = new AbortController();
    readTeamWorkspaceNavigation(menu.id, controller.signal).then((data) => {
      if (!controller.signal.aborted) setNavigation({ choice: menu, data });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted && cause instanceof ApiHttpError && cause.status === 401) expireSession();
    });
    return () => controller.abort();
  }, [menu, canFetch, loading, expireSession]);

  async function copyLink(team: IndexTeam) {
    try {
      await navigator.clipboard.writeText(new URL(link(team), window.location.origin).href);
      toast.success(t.linkCopied);
    } catch { toast.error(t.linkCopyFailed); }
  }

  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('.users-row-options'))) setMenu(undefined);
    };
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [menu]);

  function sortHeader(column: TeamIndexColumn, label: string) {
    const { direction, next } = teamIndexSortHeader(column, sort);
    const Icon = !direction ? ArrowUpDownIcon : direction === 'ascending' ? ArrowUpIcon : ArrowDownIcon;
    return {
      sort: loading ? undefined : direction,
      label: <Button variant="ghost" className="users-sort-trigger" aria-label={t.sort(label, next.endsWith('_desc'))}
        onClick={() => { setMenu(undefined); changeSort(next); }}>
        <span>{label}</span><Icon aria-hidden="true" size={14} />
      </Button>,
    };
  }
  const renderedMenu = (choice: Menu, team: IndexTeam) => {
    const allowed = navigation?.choice === choice && access(team).canCheckShortcuts ? navigation.data : undefined;
    return <DirectoryRowMenu kind={choice.kind} label={t.actions(team.name)} close={() => setMenu(undefined)}
      restore={() => choice.anchor.isConnected && choice.anchor.focus({ preventScroll: true })}
      items={[
        { id: 'copy', label: t.copyLink, icon: <Link2Icon size={16} aria-hidden="true" />, select: () => {
          choice.anchor.focus({ preventScroll: true });
          void copyLink(team);
        } },
        ...(allowed?.access_requests ? [{ id: 'requests', label: t.requests, icon: <UserRoundPlusIcon size={16} aria-hidden="true" />, select: () => open(team, 'access-requests') }] : []),
        ...(allowed?.activity ? [{ id: 'activity', label: t.activity, icon: <ActivityIcon size={16} aria-hidden="true" />, select: () => open(team, 'activity') }] : []),
        ...(allowed?.audit_trail ? [{ id: 'audit', label: t.audit, icon: <ClipboardListIcon size={16} aria-hidden="true" />, select: () => open(team, 'audit-trail') }] : []),
      ]} />;
  };
  const hasActions = rows.some((team) => access(team).canOpen);
  const columns: DataColumn<IndexTeam>[] = [
    { id: 'name', scope: 'row', ...sortHeader('name', t.name), render: (team) => {
      const identity = <><span className="users-avatar" aria-hidden="true"><NetworkIcon size={17} /></span>
        <span className="users-identity-label"><strong>{team.name}</strong>
          {team.description && <span title={team.description} className="teams-index-team-description">{team.description}</span>}</span></>;
      return access(team).canOpen ? <a href={link(team)} className="users-identity teams-index-team-link"
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); open(team, 'members');
        }}>{identity}</a> : <span className="users-identity">{identity}</span>;
    } },
    { id: 'owner', hideOnCompact: true, ...sortHeader('owner', t.owner), render: (team) => team.owner?.name ?? t.noOwner },
    { id: 'members', ...sortHeader('members', t.members), render: (team) => number.format(team.member_count) },
    { id: 'status', hideOnCompact: true, label: t.status, render: (team) => <Badge variant="outline">{team.status === 'archived' ? t.archived : t.active}</Badge> },
    ...(hasActions ? [{ id: 'actions', label: <span className="sr-only">{t.actions('')}</span>, render: (team: IndexTeam) => {
      if (!access(team).canOpen) return null;
      const current = !loading && menu?.id === team.id && menu.kind === 'dropdown' ? menu : undefined;
      return <DirectoryRowDropdown open={!!current} close={() => setMenu((previous) => previous?.id === team.id && previous.kind === 'dropdown' ? undefined : previous)}
        choose={(anchor) => setMenu({ id: team.id, anchor, kind: 'dropdown' })}
        button={<Button variant="ghost" className="users-row-menu" data-row-actions aria-label={t.actions(team.name)}><EllipsisIcon aria-hidden="true" size={18} /></Button>}>
        {current && renderedMenu(current, team)}
      </DirectoryRowDropdown>;
    } }] : []),
  ];
  if (loading && !rows.length) {
    const skeletons: DataColumn<{ id: number }>[] = columns.map(({ id, label, scope, hideOnCompact }) => ({
      id, label, scope, hideOnCompact, render: () => <Skeleton />,
    }));
    return <div className="users-table-skeleton" inert aria-hidden="true">
      <DataTable label={t.title} columns={skeletons} rows={[1, 2, 3, 4].map((id) => ({ id }))} rowId={(row) => row.id} />
    </div>;
  }
  return <DataTable label={t.title} rows={rows} rowId={(team) => team.id} columns={columns} pendingRows={loading} wrapRow={(team, row) => {
    const { canOpen } = access(team);
    const element = cloneElement(row as ReactElement<ComponentProps<'tr'>>, {
      className: canOpen ? 'teams-index-openable' : undefined,
      onClick: (event) => {
        if (!canOpen || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.target;
        if (!(target instanceof Element) || !event.currentTarget.contains(target)
          || event.currentTarget.contains(target.closest(controls)) || window.getSelection()?.toString()) return;
        open(team, 'members');
      },
    });
    if (!canOpen) return element;
    const current = !loading && menu?.id === team.id && menu.kind === 'context' ? menu : undefined;
    return <DirectoryRowContext row={element} open={!!current} close={() => setMenu((old) => old === current ? undefined : old)}
      choose={(anchor) => setMenu({ id: team.id, anchor, kind: 'context' })}
      chooseFromKeyboard={(anchor) => setMenu({ id: team.id, anchor, kind: 'dropdown' })}>
      {current && renderedMenu(current, team)}
    </DirectoryRowContext>;
  }} />;
}

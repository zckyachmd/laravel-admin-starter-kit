import { ChevronDownIcon, EllipsisIcon, HistoryIcon, ShieldCheckIcon, UserCheckIcon, UserRoundIcon, UserXIcon, UsersRoundIcon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { DirectoryRowContext, DirectoryRowDropdown, DirectoryRowMenu, type MenuAction } from './directory-row-menu';
import { DataTable, type DataColumn } from '@/components/data-table';
import { DataTablePager, type TablePageSize, type TablePagerCopy } from '@/components/data-table-pager';
import { DataTableViewport } from '@/components/data-table-viewport';
import type { ComponentProps } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { directoryPagingCopy, directoryUi, usersDirectoryCopy } from '@/locales/users';
import { maxPage, type DirectoryUser, type UsersPage, type UsersQuery } from '../api/users-api';
import { useNavigate } from '@tanstack/react-router';
import { usePortalSearchParams } from '@/lib/portal-routing';
import { userDetailLink, userRolesLink, userTeamsLink, type UserDetailTarget } from '../lib/user-detail-links';
import { DirectorySortHeader } from './directory-table-controls';
import { directorySortHeader, type DirectorySort, type DirectorySortColumn } from '../lib/directory-sort';
import { DirectoryEmpty } from './directory-empty';
import { directoryColumnLabels, isOptionalDirectoryColumn, type HiddenDirectoryColumns } from '../lib/directory-columns';
import { DirectoryTimestamp, useDirectoryTimestampFormat } from '../lib/directory-timestamps';
import { ChangeUserStatus, canChangeUserStatus } from './change-user-status';
import { AccountStatus, UserDetails, UserIdentity, UserSecurity, roleLabel, type DirectoryPresence } from './user-summary';

type TableControls = { mode: 'cursor' } & Omit<ComponentProps<typeof DataTableViewport>, 'label' | 'children' | 'resetKey'>
  | { mode: 'page'; pageSize: TablePageSize; changePageSize: (size: TablePageSize) => void; copy: TablePagerCopy; loading: string };
type Result = UsersPage | 'failed' | 'forbidden' | 'missing' | undefined;

export function DirectoryResults({ hiddenColumns, accountId, canManageRoles, canOpenTeams, locale, query, result, coolingDown, expireSession, setQuery, changeSort, table, reload, statusChanged, viewId, pendingPage, getPresence, restoreDirectoryFocus, resetEmptyResults }: {
  hiddenColumns: HiddenDirectoryColumns; accountId: number; canManageRoles: boolean; canOpenTeams: boolean; locale: Locale; query: UsersQuery; result: Result; coolingDown: boolean; expireSession: () => void; setQuery: (query: UsersQuery) => void;
  changeSort: (column: DirectorySortColumn, sort: DirectorySort) => void; table: TableControls; reload: () => void; statusChanged: (userId: number) => void; viewId: string; pendingPage: boolean; getPresence?: DirectoryPresence; restoreDirectoryFocus: () => void; resetEmptyResults: () => void;
}) {
  const copy = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const format = useDirectoryTimestampFormat(locale);
  const fields = directoryColumnLabels(locale);
  const rowId = useId();
  const navigate = useNavigate();
  const [search] = usePortalSearchParams();
  const [expanded, setExpanded] = useState<number>();
  const [menu, setMenu] = useState<{ viewId: string; page: number; user: DirectoryUser; anchor: HTMLButtonElement; kind: 'dropdown' | 'context' }>();
  const [dialog, setDialog] = useState<{ viewId: string; user: DirectoryUser; anchor: HTMLButtonElement }>();
  const [resolvedView, setResolvedView] = useState(viewId);
  if (!pendingPage && resolvedView !== viewId) {
    setResolvedView(viewId);
    setExpanded(undefined);
    setDialog(undefined);
  }
  useEffect(() => {
    if (!menu) return;
    if (pendingPage || menu.viewId !== viewId || menu.page !== (query.page ?? 1) || !result || typeof result === 'string'
      || !result.data.some((user) => user.id === menu.user.id)) {
      const frame = requestAnimationFrame(() => {
        setMenu((current) => current === menu ? undefined : current);
        if (!menu.anchor.isConnected && document.activeElement === document.body) restoreDirectoryFocus();
      });
      return () => cancelAnimationFrame(frame);
    }
    function onScroll(event: Event) {
      if (!(event.target instanceof Element && event.target.closest('.users-row-options'))) {
        setMenu((current) => current === menu ? undefined : current);
      }
    }
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [menu, pendingPage, query.page, viewId, restoreDirectoryFocus, result]);

  if (typeof result === 'string') return <div className="users-table-feedback">
    <Alert variant="destructive"><AlertDescription>{result === 'forbidden' ? authCopy[locale].forbidden : coolingDown ? authCopy[locale].limited : copy.failed}</AlertDescription></Alert>
    {result !== 'forbidden' && <Button variant="secondary" disabled={result === 'failed' && coolingDown} onClick={result === 'missing' ? () => setQuery({ team_id: undefined, page: 1 }) : reload}>
      {result === 'missing' ? ui.clear : coolingDown ? directoryPagingCopy[locale].waitToRetry : copy.retry}
    </Button>}
  </div>;
  if (result && !pendingPage && !result.data.length) {
    if (result.meta.total > 0 && (query.page ?? 1) > 1) {
      return <DirectoryEmpty locale={locale} state="page" recover={() => {
        restoreDirectoryFocus();
        setQuery({ page: 1 });
      }} />;
    }
    const filtered = Boolean(query.q || query.status || query.team_id || query.role);
    return <DirectoryEmpty locale={locale} state={filtered ? 'filtered' : 'directory'} recover={filtered ? resetEmptyResults : undefined} />;
  }

  const number = new Intl.NumberFormat(locale);
  function sortHeader(column: DirectorySortColumn, label: string) {
    const { direction, next } = directorySortHeader(column, query.sort);
    return {
      sort: pendingPage ? undefined : direction,
      label: column === 'name' ? <div className="users-name-heading">
        <DirectorySortHeader {...{ locale, column, label, direction, next, changeSort }} />
        {pendingPage && typeof result === 'object' && result.data.length > 0 && <span data-slot="directory-updating" aria-hidden="true">{ui.updating}</span>}
      </div> : <DirectorySortHeader {...{ locale, column, label, direction, next, changeSort }} />,
    };
  }
  function restore(anchor: HTMLButtonElement) {
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
    else restoreDirectoryFocus();
  }
  function items(choice: NonNullable<typeof menu>): MenuAction[] {
    const { user, anchor } = choice;
    const open = (tab: UserDetailTarget) => () => {
      void navigate(userDetailLink(user.id, tab, search.toString()));
    };
    const values: MenuAction[] = [
      { id: 'detail', label: ui.details, icon: <UserRoundIcon size={16} aria-hidden="true" />, select: open('summary') },
      { id: 'history', label: ui.accountHistory, icon: <HistoryIcon size={16} aria-hidden="true" />, select: open('history') },
    ];
    if (canManageRoles) {
      const language = search.get('lang');
      values.push({ id: 'roles', label: ui.manageRoles, icon: <UsersRoundIcon size={16} aria-hidden="true" />, select: () => {
        void navigate(userRolesLink(user.id, language));
      } });
    }
    if (canOpenTeams) {
      values.push({ id: 'access', label: ui.teamMemberships, icon: <UsersRoundIcon size={16} aria-hidden="true" />, select: () => {
        void navigate(userTeamsLink(user.name, search.get('lang')));
      } });
    }
    if (user.security !== undefined || user.can_open_security === true) {
      values.push({ id: 'security', label: ui.security, icon: <ShieldCheckIcon size={16} aria-hidden="true" />, select: open('security') });
    }
    if (typeof result === 'object' && result.meta.can_change_status === true && canChangeUserStatus(user, accountId)) {
      const Icon = user.is_disabled ? UserCheckIcon : UserXIcon;
      values.push({ id: 'status', separatorBefore: true, label: user.is_disabled ? copy.activate : copy.deactivate,
        icon: <Icon size={16} aria-hidden="true" />, destructive: !user.is_disabled, select: () => setDialog({ viewId, user, anchor }) });
    }
    return values;
  }

  function closeMenu(choice: typeof menu) {
    setMenu((current) => current === choice ? undefined : current);
  }
  function visibleChoice(user: DirectoryUser, kind: NonNullable<typeof menu>['kind']) {
    return menu?.user.id === user.id && menu.viewId === viewId && menu.page === (query.page ?? 1) && menu.kind === kind && !pendingPage ? menu : undefined;
  }
  function renderMenu(choice: NonNullable<typeof menu>) {
    return <DirectoryRowMenu kind={choice.kind} items={items(choice)} label={ui.rowLabel(choice.user.name)}
      close={() => closeMenu(choice)} restore={() => restore(choice.anchor)} />;
  }

  const columns: DataColumn<DirectoryUser>[] = [
        { id: 'name', scope: 'row', ...sortHeader('name', copy.name),
          render: (user) => <div className="users-row-person">
            <Button variant="ghost" className="users-row-expand" aria-label={(expanded === user.id ? ui.hide : ui.show) + ' · ' + user.name}
              aria-controls={expanded === user.id ? rowId + user.id : undefined} aria-expanded={expanded === user.id}
              onClick={() => setExpanded((current) => current === user.id ? undefined : user.id)}>
              <ChevronDownIcon size={17} aria-hidden="true" />
            </Button><UserIdentity user={user} locale={locale} getPresence={getPresence} />
          </div> },
        { id: 'status', ...sortHeader('status', copy.status), render: (user) => <AccountStatus user={user} locale={locale} /> },
        { id: 'role', label: copy.role, hideOnCompact: true, render: (user) => <span className="users-role users-table-text" title={roleLabel(user, locale)}>{roleLabel(user, locale)}</span> },
        { id: 'teams', label: ui.teams, hideOnCompact: true, render: (user) => user.teams?.length ? <span className="users-team-cell">
          <span className="users-table-text" title={user.teams[0]?.name}>{user.teams[0]?.name}</span>
          {user.teams.length > 1 && <span className="users-count" title={user.teams.slice(1).map((team) => team.name).join(', ')}>+{number.format(user.teams.length - 1)}</span>}
        </span> : <span aria-label={user.teams ? ui.noTeam : undefined}>—</span> },
        { id: 'security', label: ui.security, hideOnCompact: true, render: (user) => <UserSecurity user={user} locale={locale} /> },
        { id: 'last_login_at', ...sortHeader('last_login_at', fields.last_login_at), hideOnCompact: true,
          render: (user) => <DirectoryTimestamp value={user.last_login_at} {...{ locale, format }} relative /> },
        { id: 'created_at', ...sortHeader('created_at', fields.created_at), hideOnCompact: true,
          render: (user) => <DirectoryTimestamp value={user.created_at} {...{ locale, format }} /> },
        { id: 'actions', label: <span className="users-actions-heading">{ui.action}</span>, render: (user): ReactNode => {
          const choice = visibleChoice(user, 'dropdown');
          const contextOpen = Boolean(visibleChoice(user, 'context'));
          return <DirectoryRowDropdown open={Boolean(choice)} close={() => closeMenu(choice)}
            choose={(anchor) => setMenu({ viewId, page: query.page ?? 1, user, anchor, kind: 'dropdown' })}
            button={<Button variant="ghost" className="users-row-menu" data-row-actions data-directory-user-action={user.id}
              data-context-open={contextOpen || undefined} aria-label={ui.rowLabel(user.name)}>
              <EllipsisIcon size={19} aria-hidden="true" />
            </Button>}>
            {choice ? renderMenu(choice) : false}
          </DirectoryRowDropdown>;
        } },
  ];
  const visibleColumns = columns.filter(({ id }) => !isOptionalDirectoryColumn(id) || !hiddenColumns.has(id));
  if (!result || !result.data.length) {
    const skeletonColumns: DataColumn<{ id: number }>[] = visibleColumns.map(({ id, label, scope, hideOnCompact }) => ({
      id, label, scope, hideOnCompact, render: () => <LoadingCell id={id} />,
    }));
    return <div inert aria-hidden="true" className={`users-table-skeleton ${table.mode === 'cursor' ? 'data-table-viewport' : 'users-page-rows'}`}>
      <DataTable label={copy.title} columns={skeletonColumns} rows={[{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]} rowId={(row) => row.id} />
    </div>;
  }
  const { current_page: current, total: count } = result.meta;
  const last = Math.min(result.meta.last_page, maxPage);
  const contents = <TooltipProvider><DataTable pendingRows={pendingPage} label={copy.title} columns={visibleColumns} rows={result.data} rowId={(user) => user.id} wrapRow={(user, row) => {
        const choice = visibleChoice(user, 'context');
        return <DirectoryRowContext row={row} open={Boolean(choice)} close={() => closeMenu(choice)}
          choose={(anchor) => setMenu({ viewId, page: query.page ?? 1, user, anchor, kind: 'context' })}
          chooseFromKeyboard={(anchor) => setMenu({ viewId, page: query.page ?? 1, user, anchor, kind: 'dropdown' })}>
          {choice ? renderMenu(choice) : false}
        </DirectoryRowContext>;
      }}
      details={(user) => expanded === user.id ? { id: rowId + user.id, content: <UserDetails user={user} locale={locale} labelled showStatus={false} hiddenColumns={hiddenColumns} /> } : undefined} /></TooltipProvider>;

  return <>
    {table.mode === 'cursor' ? <DataTableViewport label={copy.title} resetKey={resolvedView} {...table}>{contents}</DataTableViewport> : <>
      <div className="users-page-rows" aria-busy={pendingPage || undefined}>{contents}</div>
      <DataTablePager locale={locale} copy={table.copy} current={current} last={last} total={count}
        count={result.data.length} pendingLabel={pendingPage ? table.loading : undefined} pageSize={table.pageSize} changePageSize={table.changePageSize}
        changePage={(page) => setQuery({ page })} />
    </>}
    {dialog && dialog.viewId === viewId && !pendingPage && <ChangeUserStatus user={dialog.user} accountId={accountId} refresh={reload} locale={locale} expireSession={expireSession}
      close={() => setDialog(undefined)} restoreFocus={() => restore(dialog.anchor)} saved={() => {
        setDialog(undefined);
        toast.success(copy.saved);
        statusChanged(dialog.user.id);
      }} />}
  </>;
}

function LoadingCell({ id }: { id: string }) {
  if (id === 'name') return <div className="users-row-person">
    <span className="users-row-expand" />
    <Skeleton className="users-avatar" />
    <div className="users-identity-label"><Skeleton /><Skeleton /></div>
  </div>;
  if (id === 'security') return <div className="users-loading-factors">{[1, 2, 3].map((token) => <Skeleton key={token} />)}</div>;
  return <Skeleton />;
}

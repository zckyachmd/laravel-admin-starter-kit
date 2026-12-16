import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, EllipsisIcon, HistoryIcon, UserCheckIcon, UserRoundIcon, UserXIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { DataTable, type MenuPoint } from '@/components/data-table';
import { DataTablePager, type TablePageSize, type TablePagerCopy } from '@/components/data-table-pager';
import { DataTableViewport } from '@/components/data-table-viewport';
import type { ComponentProps } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { directoryUi, statusHistoryLabel, usersDirectoryCopy } from '@/locales/users';
import { maxPage, type DirectoryUser, type UsersPage, type UsersQuery } from '../api/users-api';
import { StatusHistory } from './status-history';
import { ChangeUserStatus } from './change-user-status';
import { UserDetails, UserIdentity, UserSecurity, roleLabel, type DirectoryPresence } from './user-summary';

type TableControls = { mode: 'cursor' } & Omit<ComponentProps<typeof DataTableViewport>, 'label' | 'children'>
  | { mode: 'page'; pageSize: TablePageSize; changeSize: (size: TablePageSize) => void; copy: TablePagerCopy };
type Result = UsersPage | 'failed' | 'forbidden' | 'missing' | undefined;

export function DirectoryResults({ accountId, locale, query, result, expireSession, setQuery, table, reload, getPresence, restoreDirectoryFocus }: {
  accountId: number; locale: Locale; query: UsersQuery; result: Result; expireSession: () => void; setQuery: (query: UsersQuery) => void;
  table: TableControls; reload: () => void; getPresence?: DirectoryPresence; restoreDirectoryFocus: () => void;
}) {
  const copy = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const menuId = useId();
  const rowId = useId();
  const historyId = useId();
  const [expanded, setExpanded] = useState<number>();
  const [menu, setMenu] = useState<{ user: DirectoryUser; anchor: HTMLButtonElement; point?: MenuPoint }>();
  const [dialog, setDialog] = useState<{ kind: 'details' | 'history' | 'status'; user: DirectoryUser; anchor: HTMLButtonElement }>();

  if (result === undefined) return <>
    <p className="sr-only" role="status">{copy.loading}</p>
    <div className="users-table-skeleton" aria-hidden="true">{[0, 1, 2, 3].map((row) => <div key={row}>
      <Skeleton className="users-avatar" /><span><Skeleton /><Skeleton /></span><Skeleton className="users-skeleton-tail" />
    </div>)}</div>
  </>;
  if (typeof result === 'string') return <div className="users-table-feedback">
    <Alert variant="destructive"><AlertDescription>{result === 'forbidden' ? authCopy[locale].forbidden : copy.failed}</AlertDescription></Alert>
    {result !== 'forbidden' && <Button variant="secondary" onClick={result === 'missing' ? () => setQuery({ team_id: undefined, page: 1 }) : reload}>
      {result === 'missing' ? ui.clear : copy.retry}
    </Button>}
  </div>;
  if (!result.data.length) return <div className="users-table-feedback">
    <p role="status">{copy.empty}</p>
    {(query.q || query.status || query.team_id) && <Button variant="secondary" onClick={() => setQuery({ q: undefined, team_id: undefined, status: undefined, page: 1 })}>{ui.clear}</Button>}
  </div>;

  const number = new Intl.NumberFormat(locale);
  const current = result.meta.current_page;
  const last = Math.min(result.meta.last_page, maxPage);
  const count = result.meta.total;
  const descending = query.sort === 'name_desc';
  function restore(anchor: HTMLButtonElement) {
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
    else restoreDirectoryFocus();
  }
  function items(choice: NonNullable<typeof menu>): MenuAction[] {
    const { user, anchor } = choice;
    const select = (kind: NonNullable<typeof dialog>['kind']) => () => setDialog({ kind, user, anchor });
    const values: MenuAction[] = [
      { id: 'detail', label: ui.details, icon: <UserRoundIcon size={16} aria-hidden="true" />, select: select('details') },
      { id: 'history', label: statusHistoryLabel[locale], icon: <HistoryIcon size={16} aria-hidden="true" />, select: select('history') },
    ];
    if (typeof result === 'object' && result.meta.can_change_status === true && Number.isSafeInteger(user.status_revision) && (user.status_revision ?? -1) >= 0
      && !user.is_admin && !user.platform_role && !user.requires_setup) {
      const Icon = user.is_disabled ? UserCheckIcon : UserXIcon;
      values.push({ id: 'status', label: user.is_disabled ? copy.activate : copy.deactivate,
        icon: <Icon size={16} aria-hidden="true" />, destructive: !user.is_disabled, select: select('status') });
    }
    return values;
  }

  const contents = <TooltipProvider><DataTable label={copy.title} rows={result.data} rowId={(user) => user.id} onContext={(user, anchor, point) => setMenu({ user, anchor, point })}
      details={(user) => expanded === user.id ? { id: rowId + user.id, content: <UserDetails user={user} locale={locale} /> } : undefined}
      columns={[
        { id: 'name', scope: 'row', sort: descending ? 'descending' : 'ascending',
          label: <Button variant="ghost" onClick={() => setQuery({ sort: descending ? undefined : 'name_desc', page: 1 })}>{copy.name}
            {descending ? <ArrowDownIcon size={13} aria-hidden="true" /> : <ArrowUpIcon size={13} aria-hidden="true" />}</Button>,
          render: (user) => <div className="users-row-person">
            <Button variant="ghost" className="users-row-expand" aria-label={(expanded === user.id ? ui.hide : ui.show) + ' · ' + user.name}
              aria-controls={expanded === user.id ? rowId + user.id : undefined} aria-expanded={expanded === user.id}
              onClick={() => setExpanded((current) => current === user.id ? undefined : user.id)}>
              <ChevronDownIcon size={17} aria-hidden="true" />
            </Button><UserIdentity user={user} locale={locale} getPresence={getPresence} />
          </div> },
        { id: 'role', label: copy.role, hideOnCompact: true, render: (user) => <span className="users-role">{roleLabel(user, locale)}</span> },
        { id: 'teams', label: ui.teams, hideOnCompact: true, render: (user) => user.teams?.length ? <>
          {user.teams[0]?.name}{user.teams.length > 1 && <> <span className="users-count" title={user.teams.slice(1).map((team) => team.name).join(', ')}>+{number.format(user.teams.length - 1)}</span></>}
        </> : <span aria-label={user.teams ? ui.noTeam : undefined}>—</span> },
        { id: 'security', label: ui.security, hideOnCompact: true, render: (user) => <UserSecurity user={user} locale={locale} /> },
        { id: 'actions', label: <span className="sr-only">{ui.action}</span>, render: (user): ReactNode =>
          <Button variant="ghost" className="users-row-menu" data-row-actions aria-label={ui.rowLabel(user.name)} aria-haspopup="menu"
            aria-controls={menu?.user.id === user.id ? menuId : undefined} aria-expanded={menu?.user.id === user.id}
            onClick={(event) => {
              const anchor = event.currentTarget;
              setMenu((current) => current?.user.id === user.id ? undefined : { user, anchor });
            }}>
            <EllipsisIcon size={19} aria-hidden="true" />
          </Button> },
      ]} /></TooltipProvider>;

  return <>
    {table.mode === 'cursor' ? <DataTableViewport label={copy.title} {...table}>{contents}</DataTableViewport> : <>
      {contents}
      <DataTablePager locale={locale} copy={table.copy} current={current} last={last} total={count}
        count={result.data.length} pageSize={table.pageSize} changeSize={table.changeSize} changePage={(page) => setQuery({ page })} />
    </>}
    {menu && <ActionMenu id={menuId} anchor={menu.anchor} point={menu.point} items={items(menu)} label={ui.rowLabel(menu.user.name)} close={(focus) => {
      if (focus) restore(menu.anchor);
      setMenu(undefined);
    }} />}
    {dialog?.kind === 'status' && <ChangeUserStatus user={dialog.user} accountId={accountId} refresh={reload} locale={locale} expireSession={expireSession}
      close={() => setDialog(undefined)} restoreFocus={() => restore(dialog.anchor)} saved={() => {
        setDialog(undefined);
        toast.success(copy.saved);
        reload();
      }} />}
    {dialog && dialog.kind !== 'status' && <Dialog open onOpenChange={(open) => { if (!open) setDialog(undefined); }}>
      <DialogContent className="users-dialog users-detail-dialog" placement="responsive" onCloseAutoFocus={(event) => {
        event.preventDefault(); restore(dialog.anchor);
      }}>
        <DialogHeader title={dialog.kind === 'history' ? statusHistoryLabel[locale] : ui.details} closeLabel={ui.close} />
        <div className="users-dialog-body">
          <DialogDescription className="users-dialog-person"><strong>{dialog.user.name}</strong><span>{dialog.user.email}</span></DialogDescription>
          {dialog.kind === 'details' ? <UserDetails user={dialog.user} locale={locale} labelled />
            : <StatusHistory id={historyId} user={dialog.user} locale={locale} expireSession={expireSession} />}
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}

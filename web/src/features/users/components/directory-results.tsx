import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, EllipsisIcon, HistoryIcon, LogOutIcon, MailIcon, ShieldCheckIcon, UserCheckIcon, UserRoundIcon, UserXIcon, UsersRoundIcon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { DirectoryRowContext, DirectoryRowDropdown, DirectoryRowMenu, type MenuAction } from './directory-row-menu';
import { DataTable } from '@/components/data-table';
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
import { maxPage, readUser, type DirectoryUser, type UsersPage, type UsersQuery } from '../api/users-api';
import { useNavigate } from '@tanstack/react-router';
import { usePortalSearchParams } from '@/lib/portal-routing';
import { userDetailLink, userRolesLink, userTeamsLink, type UserDetailTarget } from '../lib/user-detail-links';
import { AssistedFactorDialog, assistedFactorLabel } from './assisted-factor-dialog';
import { readUserSecurityRecovery, type RecoveryFactor } from '../api/user-security-recovery-api';
import { EndUserSessions, endSessionsLabel } from './end-user-sessions';
import { sessionControl, type SessionControl } from '../api/user-session-control-api';
import { UserVerificationConfirm } from './recovery-controls';
import { ChangeUserStatus, canChangeUserStatus } from './change-user-status';
import { AccountStatus, UserDetails, UserIdentity, UserSecurity, roleLabel, type DirectoryPresence } from './user-summary';

type TableControls = { mode: 'cursor' } & Omit<ComponentProps<typeof DataTableViewport>, 'label' | 'children'>
  | { mode: 'page'; pageSize: TablePageSize; copy: TablePagerCopy; loading: string };
type Result = UsersPage | 'failed' | 'forbidden' | 'missing' | undefined;

export function DirectoryResults({ accountId, canManageRoles, canOpenTeams, locale, query, result, coolingDown, expireSession, setQuery, table, reload, statusChanged, pendingPage, getPresence, restoreDirectoryFocus }: {
  accountId: number; canManageRoles: boolean; canOpenTeams: boolean; locale: Locale; query: UsersQuery; result: Result; coolingDown: boolean; expireSession: () => void; setQuery: (query: UsersQuery) => void;
  table: TableControls; reload: () => void; statusChanged: (userId: number) => void; pendingPage: boolean; getPresence?: DirectoryPresence; restoreDirectoryFocus: () => void;
}) {
  const copy = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const rowId = useId();
  const navigate = useNavigate();
  const [search] = usePortalSearchParams();
  const [expanded, setExpanded] = useState<number>();
  const [menu, setMenu] = useState<{ page: number; user: DirectoryUser; anchor: HTMLButtonElement; kind: 'dropdown' | 'context' }>();
  const [dialog, setDialog] = useState<{ user: DirectoryUser; anchor: HTMLButtonElement }>();
  const [verification, setVerification] = useState<{ user: DirectoryUser; anchor: HTMLButtonElement }>();
  const [capability, setCapability] = useState<{ choice: NonNullable<typeof menu>; data: Awaited<ReturnType<typeof readUserSecurityRecovery>> }>();
  const [recovery, setRecovery] = useState<{ user: DirectoryUser; anchor: HTMLButtonElement; factor: RecoveryFactor }>();
  const [sessionMenu, setSessionMenu] = useState<{ choice: NonNullable<typeof menu>; control: SessionControl }>();
  const [endingSessions, setEndingSessions] = useState<{ user: DirectoryUser; anchor: HTMLButtonElement; control: SessionControl }>();
  useEffect(() => {
    if (pendingPage || !menu || menu.page !== query.page || menu.user.id === accountId || menu.user.is_admin
      || menu.user.platform_role || menu.user.is_disabled || menu.user.requires_setup) return;
    const abort = new AbortController();
    void readUser(menu.user.id, abort.signal).then((detail) => {
      const control = sessionControl(detail);
      if (!abort.signal.aborted && control?.can_end_all) setSessionMenu({ choice: menu, control });
    }).catch(() => { /* No projected capability, no action. */ });
    return () => abort.abort();
  }, [accountId, menu, pendingPage, query.page]);
  useEffect(() => {
    if (pendingPage || !menu || menu.page !== query.page || menu.user.id === accountId || menu.user.is_admin || menu.user.platform_role || menu.user.is_disabled || menu.user.requires_setup
      || !menu.user.security || (menu.user.security.email_verified !== false && !menu.user.security.passkey_configured && !menu.user.security.totp_configured)) return;
    const abort = new AbortController();
    void readUserSecurityRecovery(menu.user.id, abort.signal).then((data) => {
      if (!abort.signal.aborted) setCapability({ choice: menu, data });
    }).catch(() => { /* Missing or denied capability must not surface an action. */ });
    return () => abort.abort();
  }, [accountId, menu, pendingPage, query.page]);

  useEffect(() => {
    if (!menu) return;
    if (pendingPage || menu.page !== query.page || !result || typeof result === 'string'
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
  }, [menu, pendingPage, query.page, restoreDirectoryFocus, result]);

  if (result === undefined) return <>
    <p className="sr-only" role="status">{copy.loading}</p>
    <div className="users-table-skeleton" aria-hidden="true">{[0, 1, 2, 3].map((row) => <div key={row}>
      <Skeleton className="users-avatar" /><span><Skeleton /><Skeleton /></span><Skeleton className="users-skeleton-tail" />
    </div>)}</div>
  </>;
  if (typeof result === 'string') return <div className="users-table-feedback">
    <Alert variant="destructive"><AlertDescription>{result === 'forbidden' ? authCopy[locale].forbidden : coolingDown ? authCopy[locale].limited : copy.failed}</AlertDescription></Alert>
    {result !== 'forbidden' && <Button variant="secondary" disabled={result === 'failed' && coolingDown} onClick={result === 'missing' ? () => setQuery({ team_id: undefined, page: 1 }) : reload}>
      {result === 'missing' ? ui.clear : coolingDown ? directoryPagingCopy[locale].waitToRetry : copy.retry}
    </Button>}
  </div>;
  if (!result.data.length) return <div className="users-table-feedback users-table-empty">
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
    const open = (tab: UserDetailTarget) => () => {
      void navigate(userDetailLink(user.id, tab, search.toString()));
    };
    const values: MenuAction[] = [
      { id: 'detail', group: 'record', label: ui.details, icon: <UserRoundIcon size={16} aria-hidden="true" />, select: open('summary') },
      { id: 'history', group: 'record', label: ui.accountHistory, icon: <HistoryIcon size={16} aria-hidden="true" />, select: open('history') },
    ];
    if (canManageRoles) {
      const language = search.get('lang');
      values.push({ id: 'roles', group: 'access', label: ui.manageRoles, icon: <UsersRoundIcon size={16} aria-hidden="true" />, select: () => {
        void navigate(userRolesLink(user.id, language));
      } });
    }
    if (canOpenTeams) {
      values.push({ id: 'access', group: 'access', label: ui.teamMemberships, icon: <UsersRoundIcon size={16} aria-hidden="true" />, select: () => {
        void navigate(userTeamsLink(user.name, search.get('lang')));
      } });
    }
    if (user.security !== undefined) {
      values.push({ id: 'security', group: 'assistance', label: ui.security, icon: <ShieldCheckIcon size={16} aria-hidden="true" />, select: open('security') });
    }
    if (capability?.choice === choice && capability.data.can_resend_verification) {
      values.push({ id: 'verify-email', group: 'assistance', label: ui.requestVerification, icon: <MailIcon size={16} aria-hidden="true" />, select: () => {
        setVerification({ user, anchor });
      } });
    }
    if (capability?.choice === choice) {
      for (const factor of ['passkeys', 'totp'] as const) {
        if (factor === 'passkeys' ? capability.data.can_disable_passkeys : capability.data.can_disable_totp) {
          const label = assistedFactorLabel(factor, locale);
          values.push({ id: factor, group: 'assistance', label, icon: <ShieldCheckIcon size={16} aria-hidden="true" />, select: () => setRecovery({ user, anchor, factor }) });
        }
      }
    }
    if (sessionMenu?.choice === choice) {
      const control = sessionMenu.control;
      values.push({ id: 'end-sessions', group: 'assistance', label: endSessionsLabel[locale], destructive: true,
        icon: <LogOutIcon size={16} aria-hidden="true" />, select: () => setEndingSessions({ user, anchor, control }) });
    }
    if (typeof result === 'object' && result.meta.can_change_status === true && canChangeUserStatus(user, accountId)) {
      const Icon = user.is_disabled ? UserCheckIcon : UserXIcon;
      values.push({ id: 'status', group: 'lifecycle', label: user.is_disabled ? copy.activate : copy.deactivate,
        icon: <Icon size={16} aria-hidden="true" />, destructive: !user.is_disabled, select: () => setDialog({ user, anchor }) });
    }
    return values;
  }

  function closeMenu(choice: typeof menu) {
    setMenu((current) => current === choice ? undefined : current);
  }
  function visibleChoice(user: DirectoryUser, kind: NonNullable<typeof menu>['kind']) {
    return menu?.user.id === user.id && menu.page === query.page && menu.kind === kind && !pendingPage ? menu : undefined;
  }
  function renderMenu(choice: NonNullable<typeof menu>) {
    return <DirectoryRowMenu kind={choice.kind} items={items(choice)} label={ui.rowLabel(choice.user.name)}
      groupLabels={{ access: ui.accessManagement, assistance: ui.accountAssistance }}
      close={() => closeMenu(choice)} restore={() => restore(choice.anchor)} />;
  }

  const contents = <TooltipProvider><DataTable label={copy.title} rows={result.data} rowId={(user) => user.id} wrapRow={(user, row) => {
        const choice = visibleChoice(user, 'context');
        return <DirectoryRowContext row={row} open={Boolean(choice)} close={() => closeMenu(choice)}
          choose={(anchor) => setMenu({ page: query.page ?? 1, user, anchor, kind: 'context' })}
          chooseFromKeyboard={(anchor) => setMenu({ page: query.page ?? 1, user, anchor, kind: 'dropdown' })}>
          {choice ? renderMenu(choice) : false}
        </DirectoryRowContext>;
      }}
      details={(user) => expanded === user.id ? { id: rowId + user.id, content: <UserDetails user={user} locale={locale} labelled showStatus={false} /> } : undefined}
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
        { id: 'status', label: copy.status, render: (user) => <AccountStatus user={user} locale={locale} /> },
        { id: 'role', label: copy.role, hideOnCompact: true, render: (user) => <span className="users-role users-table-text" title={roleLabel(user, locale)}>{roleLabel(user, locale)}</span> },
        { id: 'teams', label: ui.teams, hideOnCompact: true, render: (user) => user.teams?.length ? <span className="users-team-cell">
          <span className="users-table-text" title={user.teams[0]?.name}>{user.teams[0]?.name}</span>
          {user.teams.length > 1 && <span className="users-count" title={user.teams.slice(1).map((team) => team.name).join(', ')}>+{number.format(user.teams.length - 1)}</span>}
        </span> : <span aria-label={user.teams ? ui.noTeam : undefined}>—</span> },
        { id: 'security', label: ui.security, hideOnCompact: true, render: (user) => <UserSecurity user={user} locale={locale} /> },
        { id: 'actions', label: <span className="sr-only">{ui.action}</span>, render: (user): ReactNode => {
          const choice = visibleChoice(user, 'dropdown');
          const contextOpen = Boolean(visibleChoice(user, 'context'));
          return <DirectoryRowDropdown open={Boolean(choice)} close={() => closeMenu(choice)}
            choose={(anchor) => setMenu({ page: query.page ?? 1, user, anchor, kind: 'dropdown' })}
            button={<Button variant="ghost" className="users-row-menu" data-row-actions data-directory-user-action={user.id}
              data-context-open={contextOpen || undefined} aria-label={ui.rowLabel(user.name)}>
              <EllipsisIcon size={19} aria-hidden="true" />
            </Button>}>
            {choice ? renderMenu(choice) : false}
          </DirectoryRowDropdown>;
        } },
      ]} /></TooltipProvider>;

  return <>
    {table.mode === 'cursor' ? <DataTableViewport label={copy.title} {...table}>{contents}</DataTableViewport> : <>
      <div className="users-page-rows" inert={pendingPage || undefined} aria-hidden={pendingPage || undefined} aria-busy={pendingPage || undefined}>{contents}</div>
      <DataTablePager locale={locale} copy={table.copy} current={current} last={last} total={count}
        count={result.data.length} pendingLabel={pendingPage ? table.loading : undefined} pageSize={table.pageSize} changePage={(page) => setQuery({ page })} />
    </>}
    {verification && <UserVerificationConfirm id={verification.user.id} {...{ accountId, locale, expireSession }}
      close={() => setVerification(undefined)}
      dialog={{ target: verification.user.name + ' · ' + verification.user.email, restoreFocus: () => restore(verification.anchor) }} />}
    {recovery && <AssistedFactorDialog user={recovery.user.id} name={recovery.user.name} email={recovery.user.email} factor={recovery.factor}
      accountId={accountId} locale={locale} expireSession={expireSession} restoreFocus={() => restore(recovery.anchor)}
      close={() => setRecovery(undefined)} refresh={() => statusChanged(recovery.user.id)} />}
    {endingSessions && <EndUserSessions id={endingSessions.user.id} name={endingSessions.user.name} email={endingSessions.user.email} control={endingSessions.control}
      {...{ accountId, locale, expireSession }} close={() => setEndingSessions(undefined)} onEnded={() => statusChanged(endingSessions.user.id)}
      restoreFocus={() => restore(endingSessions.anchor)} />}
    {dialog && <ChangeUserStatus user={dialog.user} accountId={accountId} refresh={reload} locale={locale} expireSession={expireSession}
      close={() => setDialog(undefined)} restoreFocus={() => restore(dialog.anchor)} saved={() => {
        setDialog(undefined);
        toast.success(copy.saved);
        statusChanged(dialog.user.id);
      }} />}
  </>;
}

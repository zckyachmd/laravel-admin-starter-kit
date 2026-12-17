import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, XIcon } from 'lucide-react';
import { workspacePaths } from '@/app/portal-paths';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { UsersDirectory } from './users-directory';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { AccountStatus, roleLabel } from '../components/user-summary';
import { StatusHistory } from '../components/status-history';
import { useUserDetail, useUserStatusChanged } from '../hooks/use-users-query';
import { detailTabs, type UserDetailTab, userDetailHref, userRolesHref } from '../lib/user-detail-links';
import { usersDirectoryCopy } from '@/locales/users';
import { type DirectoryUser } from '../api/users-api';
import { ChangeUserStatus, canChangeUserStatus } from '../components/change-user-status';
import './users-directory.css';
import './user-detail.css';
import { RecoveryControls } from '../components/recovery-controls';

const copy = {
  id: { title: 'Detail pengguna', summary: 'Ringkasan', access: 'Akses', security: 'Keamanan', history: 'Riwayat', profile: 'Profil akun', name: 'Nama lengkap', email: 'Email', role: 'Peran aplikasi', teams: 'Tim', noTeams: 'Belum tergabung dalam tim.', manage: 'Kelola peran', unavailable: 'Tidak tersedia', failed: 'Detail pengguna tidak dapat dimuat.', retry: 'Coba lagi', loading: 'Memuat detail pengguna', securityTitle: 'Pemulihan akses', securityHint: 'Bantu pengguna yang kehilangan metode masuk.', historyTitle: 'Perubahan status akun' },
  en: { title: 'User details', summary: 'Overview', access: 'Access', security: 'Security', history: 'History', profile: 'Account profile', name: 'Full name', email: 'Email', role: 'Application role', teams: 'Teams', noTeams: 'Not a member of any team.', manage: 'Manage roles', unavailable: 'Unavailable', failed: 'Could not load user details.', retry: 'Try again', loading: 'Loading user details', securityTitle: 'Access recovery', securityHint: 'Help the user recover access to their account.', historyTitle: 'Account status changes' },
};

export function UserDetail({ accountId, locale, expireSession, canManageRoles }: { accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean }) {
  const id = Number(useParams().userId);
  return <UserDetailContent key={accountId + ':' + id} {...{ id, accountId, locale, expireSession, canManageRoles }} />;
}

function UserDetailContent({ id, accountId, locale, expireSession, canManageRoles }: { id: number; accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean }) {
  const t = copy[locale];
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const from = query.get('from') ?? '';
  const back = new URLSearchParams(from);
  for (const key of Array.from(back.keys())) {
    if (!['q', 'status', 'team_id', 'sort', 'page', 'per_page', 'view', 'lang'].includes(key)) back.delete(key);
  }
  const language = query.get('lang');
  if (language === 'id' || language === 'en') back.set('lang', language);
  const tab = detailTabs.find((t) => t === query.get('tab')) ?? 'summary';
  const statusCopy = usersDirectoryCopy[locale];
  const [statusTarget, setStatusTarget] = useState<DirectoryUser>();
  const statusButton = useRef<HTMLButtonElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const closeRequested = useRef(false);
  useLayoutEffect(() => () => { closeRequested.current = false; }, []);
  const statusChanged = useUserStatusChanged(accountId);
  const { detail, retry } = useUserDetail(accountId, id, expireSession);

  const href = (tab: UserDetailTab) => userDetailHref(id, tab, back.toString());
  const usersHref = workspacePaths.users + (back.size ? '?' + back : '');
  return <>
    <UsersDirectory {...{ accountId, locale, expireSession, canManageRoles }} backgroundSearch={back} />
    <Drawer direction="right" open={drawerOpen} autoFocus handleOnly repositionInputs={false}
      onOpenChange={(open) => { if (!open) { closeRequested.current = true; setDrawerOpen(false); } }}>
    <DrawerContent appearance="inset" aria-describedby={undefined} onPointerDownOutside={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => {
        if (!closeRequested.current) return;
        event.preventDefault();
        closeRequested.current = false;
        void navigate(usersHref, { replace: true, state: { focusDirectory: true } });
      }}>
    <DrawerHeader>
      <DrawerTitle>{t.title}</DrawerTitle>
      <DrawerClose asChild><Button variant="ghost" className="ui-drawer-close" aria-label={locale === 'id' ? 'Tutup detail pengguna' : 'Close user details'}>
        <XIcon size={18} aria-hidden="true" />
      </Button></DrawerClose>
    </DrawerHeader>
    <div className="ui-drawer-body" data-dialog-scroll-body="">
    <div className="user-detail-view">
    {detail === undefined && <div className="ui-panel user-detail-panel" aria-busy="true">
      <span role="status" className="sr-only">{t.loading}</span>
      <div className="user-detail-placeholder">
        <Skeleton className="size-11 rounded-full" />
        <div className="min-w-0"><Skeleton className="h-4 w-36 max-w-full" /><Skeleton className="mt-2 h-3 w-44 max-w-full" /></div>
      </div>
      <Skeleton className="mt-4 h-8 w-full" />
      <Skeleton className="mt-3 h-16 w-full" />
    </div>}
    {detail === 'failed' && <div className="ui-panel user-detail-panel"><p role="alert">{t.failed}</p><Button variant="secondary" onClick={retry}>{t.retry}</Button></div>}
    {detail && detail !== 'failed' && <section className="ui-panel user-detail-panel">
      <div className="user-detail-identity">
        <span className="users-avatar" aria-hidden="true">{detail.name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]?.toLocaleUpperCase(locale)).join('')}</span>
        <div className="user-detail-identity-copy">
          <div className="user-detail-name"><h2 title={detail.name}>{detail.name}</h2><AccountStatus user={detail} locale={locale} /></div>
          <p className="ui-muted" title={detail.email}>{detail.email}</p>
        </div>
      </div>
      <nav className="user-detail-tabs" aria-label={t.title}>{detailTabs.map((section) => <Link key={section} to={href(section)} aria-current={tab === section ? 'page' : undefined}>{t[section]}</Link>)}</nav>
      <div className="user-detail-body" key={tab}>
        {tab === 'summary' && <><h3>{t.profile}</h3><dl className="users-details">
          <div><dt>{t.name}</dt><dd>{detail.name}</dd></div>
          <div><dt>{t.email}</dt><dd>{detail.email}</dd></div>
          {detail.username && <div><dt>Username</dt><dd>{detail.username}</dd></div>}
          <div><dt>{t.role}</dt><dd><span className="users-role">{detail.platform_role || detail.is_admin ? roleLabel(detail, locale) : locale === 'id' ? 'Pengguna' : 'User'}</span></dd></div>
        </dl>
          {canChangeUserStatus(detail, accountId) && <div className="mt-4">
            <Button ref={statusButton} variant="secondary"
              className={detail.is_disabled ? undefined : 'text-destructive'}
              onClick={() => setStatusTarget(detail)}>{detail.is_disabled ? statusCopy.activate : statusCopy.deactivate}</Button>
          </div>}
        </>}
        {tab === 'access' && <><h3>{t.teams}</h3>
          {detail.teams?.length ? <ul className="user-detail-teams">{detail.teams.map((team) => <li key={team.id}><strong>{team.name}</strong>
            {detail.team_roles?.find(({ team_id }) => team_id === team.id)?.roles.map((role) => <span key={role} className="users-role">{role}</span>)}
          </li>)}</ul> : <p className="ui-muted">{detail.teams ? t.noTeams : t.unavailable}</p>}
          {canManageRoles && <Link className="user-detail-link user-detail-role-link" to={userRolesHref(id, language)}>{t.manage}<ArrowRight size={14} aria-hidden="true" /></Link>}
        </>}
        {tab === 'security' && <><div className="user-detail-section-heading"><h3>{t.securityTitle}</h3><p>{t.securityHint}</p></div><RecoveryControls key={id} security={detail.security} {...{ id, accountId, locale, expireSession }} /></>}
        {tab === 'history' && <><h3>{t.historyTitle}</h3><StatusHistory id="user-detail-history" user={detail} locale={locale} expireSession={expireSession} /></>}
      </div>
    </section>}
    </div>
    </div>
    {statusTarget && <ChangeUserStatus overDrawer user={statusTarget} {...{ accountId, locale, expireSession }} refresh={retry}
      close={() => setStatusTarget(undefined)} restoreFocus={() => statusButton.current?.focus({ preventScroll: true })}
      saved={() => {
        setStatusTarget(undefined);
        toast.success(statusCopy.saved);
        statusChanged(statusTarget.id);
      }} />}
    </DrawerContent>
    </Drawer>
  </>;
}

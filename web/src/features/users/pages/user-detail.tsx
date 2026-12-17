import { UserSessionsSection } from '../components/end-user-sessions';
import { sessionControl, safePasskeyCount } from '../api/user-session-control-api';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, XIcon } from 'lucide-react';
import { workspacePaths } from '@/app/portal-paths';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { UsersDirectory } from './users-directory';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import type { Locale } from '@/locales';
import { AccountStatus, roleLabel } from '../components/user-summary';
import { StatusHistory } from '../components/status-history';
import { useUserDetail } from '../hooks/use-users-query';
import { detailTabs, type UserDetailTab, userDetailHref, userRolesHref } from '../lib/user-detail-links';
import './users-directory.css';
import './user-detail.css';
import { RecoveryControls } from '../components/recovery-controls';

const copy = {
  id: { title: 'Detail pengguna', summary: 'Ringkasan', access: 'Akses', security: 'Keamanan', history: 'Riwayat', profile: 'Profil akun', name: 'Nama lengkap', email: 'Email', role: 'Peran aplikasi', teams: 'Keanggotaan tim', noTeams: 'Belum tergabung dalam tim.', manage: 'Kelola peran', unavailable: 'Tidak tersedia', failed: 'Detail pengguna tidak dapat dimuat.', retry: 'Coba lagi', loading: 'Memuat detail pengguna', securityTitle: 'Pemulihan akses', securityHint: 'Bantu pengguna yang kehilangan metode masuk.', historyTitle: 'Perubahan status akun' },
  en: { title: 'User details', summary: 'Overview', access: 'Access', security: 'Security', history: 'History', profile: 'Account profile', name: 'Full name', email: 'Email', role: 'Application role', teams: 'Team memberships', noTeams: 'Not a member of any team.', manage: 'Manage roles', unavailable: 'Unavailable', failed: 'Could not load user details.', retry: 'Try again', loading: 'Loading user details', securityTitle: 'Access recovery', securityHint: 'Help the user recover access to their account.', historyTitle: 'Account status changes' },
};

export function UserDetail({ accountId, locale, expireSession, canManageRoles, presenceTransport }: { accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean; presenceTransport?: RealtimeTransport }) {
  const id = Number(useParams().userId);
  return <UserDetailContent key={accountId + ':' + id} {...{ id, accountId, locale, expireSession, canManageRoles, presenceTransport }} />;
}

function UserDetailContent({ id, accountId, locale, expireSession, canManageRoles, presenceTransport }: { id: number; accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean; presenceTransport?: RealtimeTransport }) {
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
  const { key: locationKey } = useLocation();
  const [drawer, setDrawer] = useState({ locationKey, open: true });
  const [emailConfirming, setEmailConfirming] = useState(false);
  const [sessionConfirming, setSessionConfirming] = useState(false);
  const closeRequested = useRef<string>(null);
  if (drawer.locationKey !== locationKey) setDrawer({ locationKey, open: true });
  useLayoutEffect(() => () => { closeRequested.current = null; }, [locationKey]);
  const { detail, retry } = useUserDetail(accountId, id, expireSession);

  const href = (tab: UserDetailTab) => userDetailHref(id, tab, back.toString());
  const sessions = detail && sessionControl(detail);
  const usersHref = workspacePaths.users + (back.size ? '?' + back : '');
  return <>
    <UsersDirectory {...{ accountId, locale, expireSession, canManageRoles, presenceTransport }} backgroundSearch={back} />
    <Drawer direction="right" open={drawer.open} autoFocus handleOnly repositionInputs={false}
      onOpenChange={(open) => {
        if (!open && closeRequested.current !== locationKey) {
          closeRequested.current = locationKey;
          setDrawer({ locationKey, open: false });
        }
      }}>
    <DrawerContent className="user-detail-drawer" aria-describedby={undefined} onPointerDownOutside={(event) => { if (emailConfirming || sessionConfirming) event.preventDefault(); }}
      onCloseAutoFocus={(event) => {
        if (closeRequested.current !== locationKey) return;
        event.preventDefault();
        closeRequested.current = null;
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
    {detail === undefined && <span role="status" className="sr-only">{t.loading}</span>}
    {detail === 'failed' && <div className="user-detail-body"><p role="alert">{t.failed}</p><Button variant="secondary" className="justify-self-start" onClick={retry}>{t.retry}</Button></div>}
    {detail !== 'failed' && <section className="user-detail-panel" aria-busy={detail === undefined || undefined}>
      <div className="user-detail-identity">
        {detail === undefined ? <>
          <Skeleton className="user-detail-avatar-placeholder rounded-full" />
          <div className="user-detail-name"><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-12" /></div>
        </> : <>
          <span className="users-avatar" aria-hidden="true">{detail.name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]?.toLocaleUpperCase(locale)).join('')}</span>
          <div className="user-detail-identity-copy">
            <div className="user-detail-name"><h2 title={detail.name}>{detail.name}</h2><AccountStatus user={detail} locale={locale} /></div>
          </div>
        </>}
      </div>
      {detail === undefined
        ? <div className="user-detail-tabs" aria-hidden="true">{detailTabs.map((section) => <span key={section} data-current={tab === section || undefined}>{t[section]}</span>)}</div>
        : <nav className="user-detail-tabs" aria-label={t.title}>{detailTabs.map((section) => <Link key={section} to={href(section)} aria-current={tab === section ? 'page' : undefined}>{t[section]}</Link>)}</nav>}
      <div className="user-detail-body" key={tab}>
        {detail === undefined ? <DetailPlaceholder tab={tab} t={t} /> : <>
        {tab === 'summary' && <><h3>{t.profile}</h3><dl className="users-details">
          <div><dt>{t.name}</dt><dd>{detail.name}</dd></div>
          <div><dt>{t.email}</dt><dd>{detail.email}</dd></div>
          {detail.username && <div><dt>Username</dt><dd>{detail.username}</dd></div>}
          <div><dt>{t.role}</dt><dd><span className="users-role">{detail.platform_role || detail.is_admin ? roleLabel(detail, locale) : locale === 'id' ? 'Pengguna' : 'User'}</span></dd></div>
        </dl>
        </>}
        {tab === 'access' && <>
          <div className="user-detail-membership-header">
            <h3>{t.teams}</h3>
            {canManageRoles && <Link className="portal-ghost user-detail-role-link" to={userRolesHref(id, language)}>
              {t.manage}<ArrowRight size={14} aria-hidden="true" />
            </Link>}
          </div>
          {detail.teams?.length ? <ul className="user-detail-teams">{detail.teams.map((team) => {
            const roles = detail.team_roles?.find(({ team_id }) => team_id === team.id)?.roles;
            return <li key={team.id}>
              <strong>{team.name}</strong>
              {roles?.length ? <div className="user-detail-team-roles">{roles.map((role) => <span key={role} className="users-role">{role}</span>)}</div> : null}
            </li>;
          })}</ul> : <p className="ui-muted">{detail.teams ? t.noTeams : t.unavailable}</p>}
        </>}
        {tab === 'security' && <><div className="user-detail-section-heading"><h3>{t.securityTitle}</h3><p>{t.securityHint}</p></div><RecoveryControls key={id} name={detail.name} security={detail.security} passkeyCount={safePasskeyCount(detail.security)} refresh={retry} onConfirmingChange={setEmailConfirming} {...{ id, accountId, locale, expireSession }} />
          {sessions && <UserSessionsSection name={detail.name} control={sessions} onEnded={retry}
            onConfirmingChange={setSessionConfirming} {...{ id, accountId, locale, expireSession }} />}
        </>}
        {tab === 'history' && <><h3>{t.historyTitle}</h3><StatusHistory id="user-detail-history" user={detail} locale={locale} expireSession={expireSession} /></>}
        </>}
      </div>
    </section>}
    </div>
    </div>
    </DrawerContent>
    </Drawer>
  </>;
}


function DetailPlaceholder({ tab, t }: { tab: UserDetailTab; t: typeof copy.en }) {
  switch (tab) {
    case 'summary':
      return <div className="user-detail-placeholder" aria-hidden="true">
        <h3>{t.profile}</h3>
        <div className="users-details">{[t.name, t.email, t.role].map((label) => <div key={label}><span>{label}</span><Skeleton className="h-4 w-36 max-w-full" /></div>)}</div>
      </div>;
    case 'access':
      return <div className="user-detail-placeholder" aria-hidden="true">
        <div className="user-detail-membership-header"><h3>{t.teams}</h3></div>
        <ul className="user-detail-teams">{[1, 2].map((n) => <li key={n}>
          <Skeleton className="h-4 w-32 max-w-full" />
          <div className="user-detail-team-roles"><Skeleton className="h-4 w-16" /></div>
        </li>)}</ul>
      </div>;
    case 'security':
      return <div className="user-detail-placeholder" aria-hidden="true">
        <div className="user-detail-section-heading"><h3>{t.securityTitle}</h3><p>{t.securityHint}</p></div>
        <ul className="user-detail-methods">{[1, 2, 3].map((n) => <li key={n} className="user-detail-method">
          <Skeleton className="size-8" /><div className="user-detail-method-label"><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-16" /></div>
        </li>)}</ul>
      </div>;
    case 'history':
      return <div className="user-detail-placeholder" aria-hidden="true">
        <h3>{t.historyTitle}</h3>
        <div className="users-history-skeleton"><Skeleton /><Skeleton /></div>
      </div>;
  }
}

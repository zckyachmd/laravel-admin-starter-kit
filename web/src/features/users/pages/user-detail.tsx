import { UserSessionsSection } from '../components/end-user-sessions';
import { sessionControl, safePasskeyCount } from '../api/user-session-control-api';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { PortalLink, usePortalLocation, usePortalSearchParams } from '@/lib/portal-routing';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, XIcon } from 'lucide-react';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { UserDirectoryPresenceContext } from '../user-directory-presence-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { AccountStatus, UserAvatar, roleLabel } from '../components/user-summary';
import { StatusHistory } from '../components/status-history';
import { ChangeUserStatus, canChangeUserStatus } from '../components/change-user-status';
import { usersDirectoryCopy } from '@/locales/users';
import { useUserDetail, useUserStatusChanged } from '../hooks/use-users-query';
import { backToDirectoryLink, detailTabs, directoryReturnSearch, type UserDetailTab, userDetailLink, userRolesLink, userTeamsLink } from '../lib/user-detail-links';
import './users-directory.css';
import './user-detail.css';
import { RoleAssignmentDialog } from '../components/role-assignment';
import { RecoveryControls, signInMethodsLabel } from '../components/recovery-controls';

const copy = {
  id: { title: 'Detail pengguna', summary: 'Ringkasan', security: 'Keamanan', history: 'Riwayat', role: 'Peran aplikasi', signIn: 'Akses masuk', enabled: 'Akun dapat masuk.', blocked: 'Akun tidak dapat masuk sebelum diaktifkan kembali.', setup: 'Penyiapan akun belum selesai.', openTeams: 'Lihat tim', roleScope: 'Berlaku di seluruh aplikasi.', noAppRole: 'Belum ada peran yang ditetapkan', accountStatus: 'Status akun', teams: 'Keanggotaan per tim', noTeams: 'Belum tergabung dalam tim.', manage: 'Kelola peran', manageTeamRoles: 'Kelola peran tim', noTeamRoles: 'Belum ada peran', unavailable: 'Tidak tersedia', failed: 'Detail pengguna tidak dapat dimuat.', retry: 'Coba lagi', loading: 'Memuat detail pengguna', securityTitle: signInMethodsLabel.id, historyTitle: 'Aktivitas akun' },
  en: { title: 'User details', summary: 'Overview', security: 'Security', history: 'History', role: 'Application role', signIn: 'Sign-in access', enabled: 'The account can sign in.', blocked: 'The account cannot sign in until reactivated.', setup: 'Account setup is not complete.', openTeams: 'View teams', roleScope: 'Applies across the application.', noAppRole: 'No role assigned', accountStatus: 'Account status', teams: 'Team memberships', noTeams: 'Not a member of any team.', manage: 'Manage roles', manageTeamRoles: 'Manage team roles', noTeamRoles: 'No roles assigned', unavailable: 'Unavailable', failed: 'Could not load user details.', retry: 'Try again', loading: 'Loading user details', securityTitle: signInMethodsLabel.en, historyTitle: 'Account activity' },
};

export function UserDetail({ id, accountId, locale, expireSession, canManageRoles, canOpenTeams }: { id: number; accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean; canOpenTeams: boolean }) {
  return <UserDetailContent key={accountId + ':' + id} {...{ id, accountId, locale, expireSession, canManageRoles, canOpenTeams }} />;
}

function UserDetailContent({ id, accountId, locale, expireSession, canManageRoles, canOpenTeams }: { id: number; accountId: number; locale: Locale; expireSession: () => void; canManageRoles: boolean; canOpenTeams: boolean }) {
  const t = copy[locale];
  const presence = useContext(UserDirectoryPresenceContext);
  const [query] = usePortalSearchParams();
  const navigate = useNavigate();
  const router = useRouter();
  const language = query.get('lang');
  const back = directoryReturnSearch(query.get('from') ?? '', language);
  const requestedMemberships = query.get('tab') === 'access' || query.get('section') === 'teams';
  const tab = detailTabs.find((t) => t === query.get('tab')) ?? 'summary';
  const { key: locationKey } = usePortalLocation();
  const [drawer, setDrawer] = useState({ locationKey, open: true });
  const [emailConfirming, setEmailConfirming] = useState(false);
  const [sessionConfirming, setSessionConfirming] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const reactivateButton = useRef<HTMLButtonElement>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const statusChanged = useUserStatusChanged(accountId);
  const [assigningTeam, setAssigningTeam] = useState<{ id: number; name: string; userName: string }>();
  const teamRolesChanged = useRef(false);
  const closeRequested = useRef<string>(null);
  if (drawer.locationKey !== locationKey) setDrawer({ locationKey, open: true });
  useLayoutEffect(() => () => { closeRequested.current = null; }, [locationKey]);
  const { detail, retry } = useUserDetail(accountId, id, expireSession);
  const membershipHeading = useRef<HTMLHeadingElement>(null);
  const membershipFocused = useRef<string>(null);
  const focusMembership = Boolean(tab === 'summary' && requestedMemberships && detail && detail !== 'failed');
  useLayoutEffect(() => {
    if (!focusMembership || membershipFocused.current === locationKey || !membershipHeading.current) return;
    const heading = membershipHeading.current;
    const frame = window.requestAnimationFrame(() => {
      membershipFocused.current = locationKey;
      heading.scrollIntoView({ block: 'nearest' });
      heading.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusMembership, locationKey]);

  // Derive typed destinations, but keep the drawer's explicit aria-current behavior via PortalLink.
  const href = (tab: UserDetailTab) => router.buildLocation(userDetailLink(id, tab, back.toString())).publicHref;
  const sessions = detail && sessionControl(detail);
  const hasApplicationRole = detail && detail !== 'failed' && (detail.platform_role || detail.is_admin);
  const hasNestedDialog = Boolean(reactivating || emailConfirming || sessionConfirming || (tab === 'history' && historyOpen) || assigningTeam);
  return <Drawer direction="right" open={drawer.open} autoFocus handleOnly repositionInputs={false}
      onOpenChange={(open) => {
        if (!open && !hasNestedDialog && closeRequested.current !== locationKey) {
          closeRequested.current = locationKey;
          setDrawer({ locationKey, open: false });
        }
      }}>
    <DrawerContent className="user-detail-drawer" aria-describedby={undefined} onPointerDownOutside={(event) => { if (hasNestedDialog) event.preventDefault(); }}
      onEscapeKeyDown={(event) => { if (hasNestedDialog) event.preventDefault(); }}
      onOpenAutoFocus={(event) => {
        if (!detailTitle.current) return;
        event.preventDefault();
        detailTitle.current.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        if (closeRequested.current !== locationKey) return;
        event.preventDefault();
        closeRequested.current = null;
        void navigate(backToDirectoryLink(back, id));
      }}>
    <DrawerHeader>
      <DrawerTitle ref={detailTitle} tabIndex={-1}>{t.title}</DrawerTitle>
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
          <div className="user-detail-identity-copy"><Skeleton className="h-4 w-28" /><Skeleton className="mt-1 h-3 w-40 max-w-full" /></div>
        </> : <>
          <TooltipProvider><UserAvatar name={detail.name} locale={locale} presence={presence.get(id)} /></TooltipProvider>
          <div className="user-detail-identity-copy">
            <h2 title={detail.name}>{detail.name}</h2>
            <p className="ui-muted" title={detail.email}>{detail.email}</p>
          </div>
          {detail.is_disabled && canChangeUserStatus(detail, accountId) &&
            <Button ref={reactivateButton} className="user-detail-reactivate" onClick={() => setReactivating(true)}>{usersDirectoryCopy[locale].activate}</Button>}
        </>}
      </div>
      {detail === undefined
        ? <div className="user-detail-tabs" aria-hidden="true">{detailTabs.map((section) => <span key={section} data-current={tab === section || undefined}>{t[section]}</span>)}</div>
        : <nav className="user-detail-tabs" aria-label={t.title}>{detailTabs.map((section) => <PortalLink key={section} to={href(section)} aria-current={tab === section ? 'page' : undefined}>{t[section]}</PortalLink>)}</nav>}
      <div className="user-detail-body" key={tab}>
        {detail === undefined ? <DetailPlaceholder {...{ tab, t, canManageRoles, canOpenTeams }} /> : <>
        {tab === 'summary' && <div className="user-detail-summary">
          <section aria-labelledby="user-detail-sign-in">
            <div className="user-detail-membership-header">
              <div><h3 id="user-detail-sign-in">{t.signIn}</h3><p className="ui-muted">{detail.requires_setup ? t.setup : detail.is_disabled ? t.blocked : t.enabled}</p></div>
              <AccountStatus user={detail} locale={locale} />
            </div>
          </section>
          <section aria-labelledby="user-detail-portal-role">
            <div className="user-detail-membership-header">
              <div><h3 id="user-detail-portal-role">{t.role}</h3><p className="ui-muted">{hasApplicationRole ? t.roleScope : t.noAppRole}</p></div>
              {canManageRoles && <PortalLink className="portal-ghost user-detail-role-link" to={router.buildLocation(userRolesLink(id, language)).publicHref}>
                {t.manage}<ArrowRight size={14} aria-hidden="true" />
              </PortalLink>}
            </div>
            {hasApplicationRole && <Badge variant="outline" className="user-detail-role-badge">{roleLabel(detail, locale)}</Badge>}
          </section>
          <section aria-labelledby="user-detail-team-memberships">
            <div className="user-detail-membership-header">
              <h3 id="user-detail-team-memberships" ref={membershipHeading} tabIndex={-1}>{t.teams}</h3>
              {canOpenTeams && <PortalLink className="portal-ghost user-detail-role-link" to={router.buildLocation(userTeamsLink(detail.name, language)).publicHref}>
                {t.openTeams}<ArrowRight size={14} aria-hidden="true" />
              </PortalLink>}
            </div>
            {detail.teams?.length ? <ul className="user-detail-teams">{detail.teams.map((team) => {
              const roles = detail.team_roles?.find(({ team_id }) => team_id === team.id)?.roles;
              const canAssign = detail.role_manageable_team_ids?.includes(team.id);
              return <li key={team.id}>
                <div className="user-detail-team-copy">
                  <strong>{team.name}</strong>
                  {roles?.length ? <div className="user-detail-team-roles">{roles.map((role) => <Badge key={role} variant="outline" className="user-detail-role-badge">{role}</Badge>)}</div>
                    : roles ? <small className="ui-muted">{t.noTeamRoles}</small> : null}
                </div>
                {canAssign && <Button variant="ghost" className="user-detail-method-action"
                  aria-label={`${t.manageTeamRoles} · ${team.name}`} onClick={() => setAssigningTeam({ ...team, userName: detail.name })}>{t.manageTeamRoles}</Button>}
              </li>;
            })}</ul> : <p className="ui-muted">{detail.teams ? t.noTeams : t.unavailable}</p>}
          </section>
        </div>}
        {tab === 'security' && <div className="user-detail-security"><RecoveryControls key={id} name={detail.name} email={detail.email} security={detail.security} passkeyCount={safePasskeyCount(detail.security)} refresh={retry} onConfirmingChange={setEmailConfirming} {...{ id, accountId, locale, expireSession }} />
          {sessions && <UserSessionsSection name={detail.name} email={detail.email} control={sessions} onEnded={retry}
            onConfirmingChange={setSessionConfirming} {...{ id, accountId, locale, expireSession }} />}
        </div>}
        {tab === 'history' && <div className="user-detail-history"><h3>{t.historyTitle}</h3><StatusHistory id="user-detail-history" user={detail} locale={locale} expireSession={expireSession} onDetailOpenChange={setHistoryOpen} /></div>}
        </>}
      </div>
    </section>}
    </div>
    </div>
    {reactivating && detail && detail !== 'failed' && <ChangeUserStatus user={detail} {...{ accountId, locale, expireSession }}
      close={() => setReactivating(false)} refresh={retry}
      restoreFocus={() => (reactivateButton.current ?? detailTitle.current)?.focus({ preventScroll: true })}
      saved={() => {
        setReactivating(false);
        statusChanged(id);
        toast.success(usersDirectoryCopy[locale].saved);
      }} />}
    {assigningTeam && <RoleAssignmentDialog
      user={{ id, name: assigningTeam.userName }} teamId={assigningTeam.id} teamName={assigningTeam.name}
      onChanged={() => { teamRolesChanged.current = true; }}
      close={() => {
        setAssigningTeam(undefined);
        if (teamRolesChanged.current) {
          teamRolesChanged.current = false;
          retry();
        }
      }} {...{ accountId, locale, expireSession }} />}
    </DrawerContent>
    </Drawer>;
}


function DetailPlaceholder({ tab, t, canManageRoles, canOpenTeams }: { tab: UserDetailTab; t: typeof copy.en; canManageRoles: boolean; canOpenTeams: boolean }) {
  switch (tab) {
    case 'summary':
      return <div className="user-detail-summary" aria-hidden="true">
        <section>
          <div className="user-detail-membership-header">
            <div className="grid gap-1"><h3>{t.signIn}</h3><Skeleton className="h-4 w-36 max-w-full" /></div>
            <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
          </div>
        </section>
        <section>
          <div className="user-detail-membership-header"><div><h3>{t.role}</h3><p className="ui-muted">{t.roleScope}</p></div>
            {canManageRoles && <span className="user-detail-role-link"><Skeleton className="h-3 w-20" /></span>}
          </div>
          <Skeleton className="h-5 w-20" />
        </section>
        <section>
          <div className="user-detail-membership-header"><h3>{t.teams}</h3>
            {canOpenTeams && <span className="user-detail-role-link"><Skeleton className="h-3 w-16" /></span>}
          </div>
          <ul className="user-detail-teams">{[1, 2].map((n) => <li key={n}>
            <Skeleton className="h-4 w-32 max-w-full" />
            <div className="user-detail-team-roles"><Skeleton className="h-4 w-16" /></div>
          </li>)}</ul>
        </section>
      </div>;
    case 'security':
      return <div className="user-detail-placeholder user-detail-security" aria-hidden="true">
        <div className="user-detail-section-heading"><h3>{t.securityTitle}</h3></div>
        <ul className="user-detail-methods">{[1, 2, 3].map((n) => <li key={n} className="user-detail-method security-method">
          <Skeleton className="h-4 w-28 max-w-full" /><Skeleton className="h-3 w-16" />
        </li>)}</ul>
      </div>;
    case 'history':
      return <div className="user-detail-placeholder" aria-hidden="true">
        <h3>{t.historyTitle}</h3>
        <div className="users-history-skeleton"><Skeleton /><Skeleton /></div>
      </div>;
  }
}

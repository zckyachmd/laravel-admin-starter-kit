import { useEffect, useEffectEvent, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { workspacePaths } from '@/app/portal-paths';
import { Drawer } from '@/components/ui/drawer';
import { UsersDirectory } from './users-directory';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';
import { AccountStatus, roleLabel, UserSecurity } from '../components/user-summary';
import { StatusHistory } from '../components/status-history';
import type { DirectoryUser } from '../api/users-api';
import { detailTabs, type UserDetailTab, userDetailHref } from '../lib/user-detail-links';
import './users-directory.css';
import './user-detail.css';
import { RecoveryControls } from '../components/recovery-controls';

const copy = {
  id: { title: 'Detail pengguna', back: 'Kembali ke Pengguna', summary: 'Ringkasan', access: 'Akses', security: 'Keamanan', history: 'Riwayat', profile: 'Profil akun', role: 'Peran aplikasi', teams: 'Tim', noTeams: 'Belum tergabung dalam tim.', manage: 'Kelola peran', unavailable: 'Tidak tersedia', failed: 'Detail pengguna tidak dapat dimuat.', retry: 'Coba lagi', securityTitle: 'Metode keamanan', historyTitle: 'Perubahan status akun' },
  en: { title: 'User details', back: 'Back to User Directory', summary: 'Overview', access: 'Access', security: 'Security', history: 'History', profile: 'Account profile', role: 'Application role', teams: 'Teams', noTeams: 'Not a member of any team.', manage: 'Manage roles', unavailable: 'Unavailable', failed: 'Could not load user details.', retry: 'Try again', securityTitle: 'Security methods', historyTitle: 'Account status changes' },
};
type Detail = DirectoryUser & { username?: string | null };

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
  const [detail, setDetail] = useState<Detail | 'failed'>();
  const [revision, setRevision] = useState(0);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    if (!Number.isSafeInteger(id) || id <= 0) { setDetail('failed'); return; }
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetchWithApiTelemetry('/api/v1/users/' + id, { signal: abort.signal, headers: { Accept: 'application/json' } });
        if (abort.signal.aborted) return;
        if (response.status === 401) { expire(); return; }
        if (!response.ok) { setDetail('failed'); return; }
        const { data } = await response.json() as { data?: Detail };
        if (!abort.signal.aborted) setDetail(data?.id === id && typeof data.name === 'string' ? data : 'failed');
      } catch { if (!abort.signal.aborted) setDetail('failed'); }
    })();
    return () => abort.abort();
  }, [id, accountId, revision]);

  const href = (tab: UserDetailTab) => userDetailHref(id, tab, back.toString());
  const usersHref = workspacePaths.users + (back.size ? '?' + back : '');
  return <>
    <UsersDirectory {...{ accountId, locale, expireSession, canManageRoles }} backgroundSearch={back} />
    <Drawer title={t.title} closeLabel={locale === 'id' ? 'Tutup detail pengguna' : 'Close user details'}
      onClose={() => void navigate(usersHref, { replace: true, state: { focusDirectory: true } })}>
    <div className="user-detail-view">
    <Link className="user-detail-link" to={usersHref} replace state={{ focusDirectory: true }}><ArrowLeft size={15} aria-hidden="true" />{t.back}</Link>
    {detail === undefined && <div className="ui-panel user-detail-panel" aria-busy="true"><Skeleton className="h-12 w-52" /><Skeleton className="mt-4 h-8 w-full" /></div>}
    {detail === 'failed' && <div className="ui-panel user-detail-panel"><p role="alert">{t.failed}</p><Button variant="secondary" onClick={() => { setDetail(undefined); setRevision((x) => x + 1); }}>{t.retry}</Button></div>}
    {detail && detail !== 'failed' && <section className="ui-panel user-detail-panel">
      <div className="user-detail-identity">
        <span className="users-avatar" aria-hidden="true">{detail.name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]?.toLocaleUpperCase(locale)).join('')}</span>
        <div><div className="user-detail-name"><h2>{detail.name}</h2><AccountStatus user={detail} locale={locale} /></div><p className="ui-muted">{detail.email}</p></div>
      </div>
      <nav className="user-detail-tabs" aria-label={t.title}>{detailTabs.map((section) => <Link key={section} to={href(section)} aria-current={tab === section ? 'page' : undefined}>{t[section]}</Link>)}</nav>
      <div className="user-detail-body" key={tab}>
        {tab === 'summary' && <><h3>{t.profile}</h3><dl className="users-details">
          {detail.username && <div><dt>Username</dt><dd>{detail.username}</dd></div>}
          <div><dt>{t.role}</dt><dd><span className="users-role">{detail.platform_role || detail.is_admin ? roleLabel(detail, locale) : locale === 'id' ? 'Pengguna' : 'User'}</span></dd></div>
        </dl></>}
        {tab === 'access' && <><h3>{t.teams}</h3>
          {detail.teams?.length ? <ul className="user-detail-teams">{detail.teams.map((team) => <li key={team.id}><strong>{team.name}</strong></li>)}</ul> : <p className="ui-muted">{detail.teams ? t.noTeams : t.unavailable}</p>}
          {canManageRoles && <Link className="user-detail-link user-detail-role-link" to={workspacePaths.roles + (language ? '?lang=' + encodeURIComponent(language) : '')}>{t.manage}<ArrowRight size={14} aria-hidden="true" /></Link>}
        </>}
        {tab === 'security' && <><h3>{t.securityTitle}</h3><UserSecurity user={detail} locale={locale} labelled /><RecoveryControls key={id} {...{ id, accountId, locale, expireSession }} /></>}
        {tab === 'history' && <><h3>{t.historyTitle}</h3><StatusHistory id="user-detail-history" user={detail} locale={locale} expireSession={expireSession} /></>}
      </div>
    </section>}
    </div>
    </Drawer>
  </>;
}

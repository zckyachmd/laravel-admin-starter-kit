import { directorySectionIds } from '@/features/users/directory-sections';
import { useEffect, useEffectEvent, useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AccessRequestMonitor } from '@/features/access-requests/components/access-request-monitor';
import { roleAssignmentLabel, RoleAssignmentDialog } from '@/features/users/components/role-assignment';
import { RoleManagement } from '@/features/users/components/role-management';
import { useLocation, useNavigate } from 'react-router';
import { ApiHttpError } from '@/lib/api/errors';
import { teamDirectoryCopy } from '@/locales/teams';
import { maxSearchLength, usersQuery } from '@/features/users/api/users-api';
import { exportTeamUsersHref, listTeamUsers, type TeamDirectoryPage } from '../api/team-directory-api';
import { TeamAdmission } from '../components/team-admission';
import type { Locale } from '@/locales';

export function TeamDirectory({ teamId, teamName, locale, expireSession, readOnly = false }: {
  teamId: number; teamName?: string; readOnly?: boolean; locale: Locale; expireSession: () => void;
}) {
  const text = teamDirectoryCopy[locale];
  const expire = useEffectEvent(expireSession);
  const location = useLocation();
  const navigate = useNavigate();
  const { q, page } = usersQuery(new URLSearchParams(location.search));
  const [revision, setRevision] = useState(0);
  const queryKey = JSON.stringify([teamId, q, page, revision]);
  const [result, setResult] = useState<{ key: string; data?: TeamDirectoryPage }>();
  const [assigning, setAssigning] = useState<TeamDirectoryPage['data'][number]>();
  const selected = result?.key === queryKey ? result : undefined;
  const canManageAccess = !readOnly && selected?.data?.meta.can_manage_access === true;

  const correctPage = useEffectEvent((nextPage: number) => {
    const params = new URLSearchParams(location.search);
    if (nextPage > 1) params.set('page', String(nextPage));
    else params.delete('page');
    void navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true, state: location.state });
  });

  useEffect(() => {
    const controller = new AbortController();
    listTeamUsers(teamId, { q, page }, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      if (page > data.meta.last_page) {
        correctPage(Math.max(1, data.meta.last_page));
        return;
      }
      setResult({ key: queryKey, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      setResult({ key: queryKey });
    });
    return () => controller.abort();
  }, [page, q, queryKey, teamId]);

  function updateQuery(nextSearch: string | undefined, nextPage: number) {
    const params = new URLSearchParams(location.search);
    if (nextSearch) params.set('q', nextSearch);
    else params.delete('q');
    if (nextPage > 1) params.set('page', String(nextPage));
    else params.delete('page');
    if (params.toString() !== new URLSearchParams(location.search).toString()) {
      void navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { state: location.state });
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '');
    updateQuery(usersQuery(new URLSearchParams({ q })).q, 1);
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="ui-title">{text.title}{teamName && <> · {teamName}</>}</h1>
      {readOnly ? <p className="text-sm">{text.readOnly}</p> : <TeamAdmission team={teamId} {...{ teamName, locale, expireSession }} refreshMembers={() => setRevision((revision) => revision + 1)} />}
    </div>
    <section className="ui-panel mt-4 grid gap-3" aria-busy={!selected}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={search} role="search">
        <label className="ui-field min-w-0 flex-1"><span>{text.search}</span><input key={q} name="q" type="search" className="ui-input" maxLength={maxSearchLength} defaultValue={q} /></label>
        <Button type="submit">{text.apply}</Button>
      </form>
      {!selected && <p role="status">{text.waiting}</p>}
      {selected && !selected.data && <Alert variant="warning"><AlertDescription>{text.unavailable}</AlertDescription></Alert>}
      {selected?.data && <>
        {!readOnly && <a className="w-fit text-sm underline" href={exportTeamUsersHref(teamId, q)}>{text.export}</a>}
        {selected.data.data.length === 0 ? <p>{text.empty}</p> : <ul className="grid divide-y">
          {selected.data.data.map((member) => <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="grid min-w-0">
              <span className="font-medium wrap-anywhere">{member.name}</span>
              <span className="text-sm wrap-anywhere">{member.email}</span>
            </div>
            {canManageAccess && <Button variant="secondary" aria-haspopup="dialog"
              aria-label={`${roleAssignmentLabel[locale]} · ${member.name}`} onClick={() => setAssigning(member)}>{roleAssignmentLabel[locale]}</Button>}
          </li>)}
        </ul>}
        {selected.data.meta.last_page > 1 && <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => updateQuery(q, page - 1)}>{text.previous}</Button>
          <Button variant="secondary" disabled={page >= selected.data.meta.last_page}
            onClick={() => updateQuery(q, page + 1)}>{text.next}</Button>
        </div>}
      </>}
    </section>
    {!readOnly && <><div id={directorySectionIds.accessRequests} tabIndex={-1}><AccessRequestMonitor teamId={teamId} locale={locale} expireSession={expireSession} /></div>
    <div id={directorySectionIds.roles} tabIndex={-1}><RoleManagement teamId={teamId} locale={locale} expireSession={expireSession} /></div>
    {canManageAccess && assigning && <RoleAssignmentDialog teamId={teamId} teamName={teamName} user={assigning} locale={locale} expireSession={expireSession} close={() => setAssigning(undefined)} />}</>}
  </>;
}

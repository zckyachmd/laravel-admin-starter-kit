import { useEffect, useEffectEvent, useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AccessRequestMonitor } from '@/features/access-requests/components/access-request-monitor';
import { roleAssignmentLabel, RoleAssignmentDialog } from '@/features/users/components/role-assignment';
import { RoleManagement } from '@/features/users/components/role-management';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import { TeamAdmission } from './team-admission';
import type { Locale } from '@/locales';

type DirectoryPage = operations['listTeamUsers']['responses'][200]['content']['application/json'];

const labels = {
  en: { title: 'Team members', readOnly: 'Read-only access', search: 'Search members', apply: 'Search', waiting: 'Loading members…', unavailable: 'This team directory is unavailable.',
    empty: 'No matching members.', previous: 'Previous', next: 'Next', name: 'Name', email: 'Email', export: 'Download team directory' },
  id: { title: 'Anggota tim', readOnly: 'Akses hanya baca', search: 'Cari anggota', apply: 'Cari', waiting: 'Memuat anggota…', unavailable: 'Direktori tim tidak tersedia.',
    empty: 'Tidak ada anggota yang cocok.', previous: 'Sebelumnya', next: 'Selanjutnya', name: 'Nama', email: 'Email', export: 'Unduh direktori tim' },
};

export function TeamDirectory({ teamId, teamName, locale, expireSession, readOnly = false }: {
  teamId: number; teamName?: string; readOnly?: boolean; locale: Locale; expireSession: () => void;
}) {
  const text = labels[locale];
  const expire = useEffectEvent(expireSession);
  const [query, setQuery] = useState({ q: '', page: 1 });
  const [result, setResult] = useState<{ query: typeof query; data?: DirectoryPage }>();
  const [assigning, setAssigning] = useState<DirectoryPage['data'][number]>();
  const selected = result?.query === query ? result : undefined;
  const canManageAccess = !readOnly && selected?.data?.meta.can_manage_access === true;

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/teams/{team}/users', {
      signal: controller.signal,
      params: { path: { team: teamId }, query: { page: query.page, ...(query.q ? { q: query.q } : {}) } },
    }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      setResult({ query, data: response.ok ? data : undefined });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ query });
    });
    return () => controller.abort();
  }, [query, teamId]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    setQuery({ q, page: 1 });
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="ui-title">{text.title}{teamName && <> · {teamName}</>}</h1>
      {readOnly ? <p className="text-sm">{text.readOnly}</p> : <TeamAdmission team={teamId} {...{ teamName, locale, expireSession }} refreshMembers={() => setQuery((previous) => ({ ...previous }))} />}
    </div>
    <section className="ui-panel mt-4 grid gap-3" aria-busy={!selected}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={search} role="search">
        <label className="ui-field min-w-0 flex-1"><span>{text.search}</span><input name="q" type="search" className="ui-input" maxLength={100} /></label>
        <Button type="submit">{text.apply}</Button>
      </form>
      {!selected && <p role="status">{text.waiting}</p>}
      {selected && !selected.data && <Alert variant="warning"><AlertDescription>{text.unavailable}</AlertDescription></Alert>}
      {selected?.data && <>
        {!readOnly && <a className="w-fit text-sm underline" href={`/api/v1/teams/${teamId}/users/export${query.q ? '?q=' + encodeURIComponent(query.q) : ''}`}>{text.export}</a>}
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
          <Button variant="secondary" disabled={query.page <= 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>{text.previous}</Button>
          <Button variant="secondary" disabled={query.page >= selected.data.meta.last_page}
            onClick={() => setQuery({ ...query, page: query.page + 1 })}>{text.next}</Button>
        </div>}
      </>}
    </section>
    {!readOnly && <><div id="users-access-requests" tabIndex={-1}><AccessRequestMonitor teamId={teamId} locale={locale} expireSession={expireSession} /></div>
    <div id="users-roles" tabIndex={-1}><RoleManagement teamId={teamId} locale={locale} expireSession={expireSession} /></div>
    {canManageAccess && assigning && <RoleAssignmentDialog teamId={teamId} teamName={teamName} user={assigning} locale={locale} expireSession={expireSession} close={() => setAssigning(undefined)} />}</>}
  </>;
}

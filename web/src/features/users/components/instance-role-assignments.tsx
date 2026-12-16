import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { usersDirectoryCopy } from '@/locales/users';
import { listUsers, maxSearchLength, usersQuery, type UsersPage } from '../api/users-api';
import { RoleAssignmentDialog, roleAssignmentLabel } from './role-assignment';

const headings = { en: 'Application role assignments', id: 'Penugasan peran aplikasi' };
type UserRow = UsersPage['data'][number];
type Filters = { q?: string; page: number };

export function InstanceRoleAssignments({ locale, expireSession, accountId }: { locale: Locale; accountId: number; expireSession: () => void }) {
  const t = usersDirectoryCopy[locale];
  const expire = useEffectEvent(expireSession);
  const [filters, filter] = useState<Filters>({ page: 1 });
  const [load, reload] = useState(0);
  const [result, show] = useState<{ filters: Filters; data: UsersPage | 'failed' | 'denied' }>();
  const [selected, select] = useState<UserRow>();
  const target = useRef<HTMLButtonElement>(null);
  const current = result?.filters === filters ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void listUsers({ q: filters.q, page: filters.page }, controller.signal).then((data) => {
      if (!controller.signal.aborted) show({ filters, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expire();
      show({ filters, data: status === 403 ? 'denied' : 'failed' });
    });
    return () => controller.abort();
  }, [filters, load]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    filter({ q: usersQuery(new URLSearchParams({ q: String(new FormData(event.currentTarget).get('q') ?? '') })).q, page: 1 });
  }

  if (current === 'denied') return null;
  const data = current && current !== 'failed' ? current : undefined;
  const canAssign = data?.meta.custom_role_assignment_available === true;
  const canEdit = (row: UserRow) => canAssign && !row.is_disabled && !row.is_admin && !row.platform_role && row.requires_setup !== true;
  const rows = data?.data.filter((row) => !!row.platform_role || canEdit(row));
  return <section className="ui-panel mt-4 grid gap-3" aria-busy={!current}>
    <h2 className="font-semibold">{headings[locale]}</h2>
    <form onSubmit={search} role="search" className="flex flex-wrap items-end gap-2">
      <label className="ui-field min-w-0 flex-1"><span>{t.search}</span>
        <input className="ui-input" type="search" name="q" defaultValue={filters.q} maxLength={maxSearchLength} />
      </label>
      <Button type="submit">{t.apply}</Button>
    </form>
    {!current && <p role="status">{t.loading}</p>}
    {current === 'failed' && <Alert variant="warning"><AlertDescription>{t.failed}</AlertDescription>
      <AlertAction><Button variant="secondary" onClick={() => { show(undefined); reload((revision) => revision + 1); }}>{t.retry}</Button></AlertAction>
    </Alert>}
    {rows && (rows.length > 0 ? <ul className="divide-y divide-[var(--line)]">
      {rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 wrap-anywhere"><strong>{row.name}</strong><p className="text-sm text-[var(--muted)]">{row.email}</p></div>
        <Button variant="secondary" aria-label={`${roleAssignmentLabel[locale]} · ${row.name}`} disabled={Boolean(selected)}
          onClick={(event) => { target.current = event.currentTarget; select(row); }}>{roleAssignmentLabel[locale]}</Button>
      </li>)}
    </ul> : <p>{t.empty}</p>)}
    {data && data.meta.last_page > 1 && <nav aria-label={t.pages} className="flex gap-2">
      <Button variant="secondary" disabled={filters.page <= 1} onClick={() => filter({ ...filters, page: filters.page - 1 })}>{t.previous}</Button>
      <Button variant="secondary" disabled={filters.page >= data.meta.last_page} onClick={() => filter({ ...filters, page: filters.page + 1 })}>{t.next}</Button>
    </nav>}
    {selected && <RoleAssignmentDialog accountId={accountId} user={selected} locale={locale} expireSession={expireSession}
      platformRole={selected.platform_role} canEdit={canEdit(selected)} close={() => { select(undefined); requestAnimationFrame(() => target.current?.focus()); }} />}
  </section>;
}

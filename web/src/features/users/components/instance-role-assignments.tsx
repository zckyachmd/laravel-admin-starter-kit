import { isPublicEntityId } from '@/lib/public-entity-id';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { usePortalSearchParams } from '@/lib/portal-routing';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { usersDirectoryCopy } from '@/locales/users';
import { listUsers, maxSearchLength, usersQuery, type UsersPage } from '../api/users-api';
import { RoleAssignmentDialog, roleAssignmentLabel } from './role-assignment';

import './roles-page.css';

const headings = { en: 'Application role assignments', id: 'Penugasan peran aplikasi' };
type UserRow = UsersPage['data'][number];
type Filters = { q?: string; page: number; targetId?: string };

type Props = { locale: Locale; expireSession: () => void; accountId: string };

export function InstanceRoleAssignments(props: Props) {
  const [params] = usePortalSearchParams();
  const hint = params.get('user') ?? '';
  const targetId = isPublicEntityId(hint) ? hint : undefined;
  return <InstanceRolePicker key={targetId ?? 'directory'} {...props} targetId={targetId} />;
}

function InstanceRolePicker({ locale, expireSession, accountId, targetId }: Props & { targetId?: string }) {
  const t = usersDirectoryCopy[locale];
  const expire = useEffectEvent(expireSession);
  const [filters, filter] = useState<Filters>({ page: 1, targetId });
  const [load, reload] = useState(0);
  const [result, show] = useState<{ filters: Filters; data: UsersPage | 'failed' | 'denied' }>();
  const [selected, select] = useState<UserRow>();
  const target = useRef<HTMLButtonElement>(null);
  const current = result?.filters === filters ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    async function loadRows() {
      if (!filters.targetId) return listUsers({ q: filters.q, page: filters.page }, controller.signal);
      const user = await api.GET('/api/v1/users/{user}', { params: { path: { user: filters.targetId } }, signal: controller.signal });
      if (user.response.status !== 200) throw new ApiHttpError(user.response.status);
      const detail = user.data?.data;
      if (!detail || detail.id !== filters.targetId) throw new ApiHttpError(404);
      const data = await listUsers({ q: Array.from(detail.email).slice(0, maxSearchLength).join(''), page: 1, per_page: 50 }, controller.signal);
      return { ...data, data: data.data.filter(({ id }) => id === filters.targetId) };
    }
    void loadRows().then((data) => {
      if (!controller.signal.aborted) show({ filters, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expire();
      show({ filters, data: status === 403 && !filters.targetId ? 'denied' : 'failed' });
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
  return <section className="roles-card roles-assignment ui-panel" aria-label={headings[locale]} aria-busy={!current}>
    <h2 className="roles-heading">{headings[locale]}</h2>
    <form onSubmit={search} role="search" className="roles-search">
      <label className="ui-field min-w-0 flex-1"><span>{t.search}</span>
        <input className="ui-input" type="search" name="q" defaultValue={filters.q} maxLength={maxSearchLength} />
      </label>
      <Button type="submit">{t.apply}</Button>
    </form>
    {!current && <p role="status">{t.loading}</p>}
    {current === 'failed' && <Alert variant="warning"><AlertDescription>{t.failed}</AlertDescription>
      <AlertAction><Button variant="secondary" onClick={() => { show(undefined); reload((revision) => revision + 1); }}>{t.retry}</Button></AlertAction>
    </Alert>}
    {rows && (rows.length > 0 ? <ul className="roles-rows">
      {rows.map((row) => <li key={row.id} className="roles-row">
        <div className="min-w-0 wrap-anywhere"><strong>{row.name}</strong><p className="text-sm text-[var(--muted)]">{row.email}</p></div>
        <Button variant="secondary" aria-label={`${roleAssignmentLabel[locale]} · ${row.name}`} disabled={Boolean(selected)}
          onClick={(event) => { target.current = event.currentTarget; select(row); }}>{roleAssignmentLabel[locale]}</Button>
      </li>)}
    </ul> : <p>{t.empty}</p>)}
    {data && !filters.targetId && data.meta.last_page > 1 && <nav aria-label={t.pages} className="flex gap-2">
      <Button variant="secondary" disabled={filters.page <= 1} onClick={() => filter({ ...filters, page: filters.page - 1 })}>{t.previous}</Button>
      <Button variant="secondary" disabled={filters.page >= data.meta.last_page} onClick={() => filter({ ...filters, page: filters.page + 1 })}>{t.next}</Button>
    </nav>}
    {selected && <RoleAssignmentDialog contentClassName="roles-assignment-dialog" accountId={accountId} user={selected} locale={locale} expireSession={expireSession}
      platformRole={selected.platform_role} canEdit={canEdit(selected)} close={() => { select(undefined); requestAnimationFrame(() => target.current?.focus()); }} />}
  </section>;
}

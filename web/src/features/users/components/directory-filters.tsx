import { useEffect, useEffectEvent, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { usePortalLocation } from '@/lib/portal-routing';
import { Field, FieldLabel } from '@/components/ui/field';
import { SelectField } from '@/components/ui/select-field';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { directoryRoles, parseDirectoryRole, type DirectoryTeam, type UsersQuery } from '../api/users-api';
import { directoryRoleLabel } from './user-summary';

export type DirectoryFilterDraft = Pick<UsersQuery, 'status' | 'team_id' | 'role'>;
export const directoryDebounce = 250;
export type DirectoryFilterHandle = { cancelDraft: () => void; takeDraft: () => DirectoryFilterDraft | undefined; focusStatus: () => boolean };

export function DirectoryFilters({ id, open, locale, query, teams, apply, close, ref }: {
  ref?: Ref<DirectoryFilterHandle>; id: string; open: boolean; locale: Locale; query: UsersQuery; teams?: DirectoryTeam[]; apply: (filter: UsersQuery) => void; close: () => void;
}) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  const labelId = useId();
  const { key: locationKey } = usePortalLocation();
  const statusTrigger = useRef<HTMLButtonElement>(null);
  const commitTimer = useRef<number>(undefined);
  const [pending, setPending] = useState<{ key: string; filter: DirectoryFilterDraft }>();
  const draft = pending?.key === locationKey ? pending.filter : { status: query.status, team_id: query.team_id, role: query.role };
  const commit = useEffectEvent(apply);
  function cancelDraft() {
    window.clearTimeout(commitTimer.current);
    setPending(undefined);
  }
  useImperativeHandle(ref, () => ({
    cancelDraft,
    takeDraft() {
      if (pending?.key !== locationKey) return;
      cancelDraft();
      return pending.filter;
    },
    focusStatus() {
      if (!statusTrigger.current?.offsetWidth) return false;
      statusTrigger.current.focus({ preventScroll: true });
      return true;
    },
  }));

  useEffect(() => {
    if (!pending || pending.key !== locationKey ||
        (pending.filter.status === query.status && pending.filter.team_id === query.team_id && pending.filter.role === query.role)) return;
    const timer = window.setTimeout(() => commit({ ...pending.filter, page: 1 }), directoryDebounce);
    commitTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [pending, locationKey, query.status, query.team_id, query.role]);

  function select(filter: DirectoryFilterDraft) {
    setPending({ key: locationKey, filter });
  }

  const filterValue = (name: string) => (value: string, label: string) => <>
    {value === 'all' ? <><span className="users-filter-compact-value">{label}</span><span className="users-filter-wide-value">{name}</span></>
      : <><span className="users-filter-wide-value">{name} · </span>{label}</>}
  </>;

  return <section id={id} data-open={open || undefined} className="users-inline-filters" aria-labelledby={labelId}
    onKeyDown={(event) => {
      if (open && event.key === 'Escape' && !event.defaultPrevented) {
        event.stopPropagation();
        close();
      }
    }}>
    <h2 id={labelId} className="sr-only">{ui.filterTitle}</h2>
    <div className="users-filter-controls">
      <div className="users-filter-form">
        {teams !== undefined && <Field>
          <FieldLabel className="users-filter-field-label" htmlFor={id + '-team'}>{ui.teams}</FieldLabel>
          <SelectField nonModal density="compact" contentClassName="users-filter-options" id={id + '-team'} value={String(draft.team_id ?? 'all')}
            options={[{ value: 'all', label: ui.allTeams }, ...teams.map((team) => ({ value: String(team.id), label: team.name }))]}
            renderValue={filterValue(ui.teams)}
            search={{ label: locale === 'id' ? 'Cari tim' : 'Search teams', empty: locale === 'id' ? 'Tidak ada tim.' : 'No teams found.' }}
            onValueChange={(team) => select({ ...draft, team_id: team === 'all' ? undefined : Number(team) })} />
        </Field>}
        <Field>
          <FieldLabel className="users-filter-field-label" htmlFor={id + '-status'}>{copy.status}</FieldLabel>
          <SelectField nonModal density="compact" contentClassName="users-filter-options" id={id + '-status'} triggerRef={statusTrigger} value={draft.status ?? 'all'}
            options={[{ value: 'all', label: ui.allStatuses }, { value: 'active', label: copy.active }, { value: 'disabled', label: copy.disabled }]}
            renderValue={filterValue(copy.status)}
            onValueChange={(status) => select({ ...draft, status: status === 'active' || status === 'disabled' ? status : undefined })} />
        </Field>
        <Field>
          <FieldLabel className="users-filter-field-label" htmlFor={id + '-role'}>{ui.applicationRole}</FieldLabel>
          <SelectField nonModal density="compact" contentClassName="users-filter-options" id={id + '-role'} value={draft.role ?? 'all'}
            options={[{ value: 'all', label: ui.allRoles }, ...directoryRoles.map((role) => ({ value: role, label: directoryRoleLabel(role, locale) }))]}
            renderValue={filterValue(ui.applicationRole)}
            onValueChange={(role) => select({ ...draft, role: parseDirectoryRole(role) })} />
        </Field>
      </div>
    </div>
  </section>;
}

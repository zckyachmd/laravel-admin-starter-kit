import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { DirectoryTeam, UsersQuery } from '../api/users-api';

export function DirectoryFilters({ id, locale, query, teams, apply, close }: {
  id: string; locale: Locale; query: UsersQuery; teams?: DirectoryTeam[]; apply: (filter: UsersQuery) => void; close: () => void;
}) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  const labelId = useId();
  const [draft, setDraft] = useState<UsersQuery>(query);

  return <section id={id} className="users-inline-filters" aria-labelledby={labelId}>
    <h2 id={labelId}>{ui.filterTitle}</h2>
    <form className="users-filter-form" onSubmit={(event) => {
      event.preventDefault();
      apply({ status: draft.status, team_id: draft.team_id, sort: draft.sort, page: 1 });
      close();
    }}>
      <Field>
        <FieldLabel htmlFor={id + '-status'}>{copy.status}</FieldLabel>
        <Select value={draft.status ?? 'all'} onValueChange={(status) => setDraft((item) => ({ ...item, status: status === 'active' || status === 'disabled' ? status : undefined }))}>
          <SelectTrigger id={id + '-status'}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{copy.all}</SelectItem><SelectItem value="active">{copy.active}</SelectItem><SelectItem value="disabled">{copy.disabled}</SelectItem></SelectContent>
        </Select>
      </Field>
      {teams !== undefined && <Field>
        <FieldLabel htmlFor={id + '-team'}>{ui.teams}</FieldLabel>
        <Select value={draft.team_id ? String(draft.team_id) : 'all'} onValueChange={(team) => setDraft((item) => ({ ...item, team_id: teams.find(({ id }) => String(id) === team)?.id }))}>
          <SelectTrigger id={id + '-team'}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{ui.allTeams}</SelectItem>{teams.map((team) => <SelectItem key={team.id} value={String(team.id)}>{team.name}</SelectItem>)}</SelectContent>
        </Select>
      </Field>}
      <Field>
        <FieldLabel htmlFor={id + '-sort'}>{ui.sort}</FieldLabel>
        <Select value={draft.sort ?? 'name_asc'} onValueChange={(sort) => setDraft((item) => ({ ...item, sort: sort === 'name_desc' ? sort : undefined }))}>
          <SelectTrigger id={id + '-sort'}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="name_asc">{ui.ascending}</SelectItem><SelectItem value="name_desc">{ui.descending}</SelectItem></SelectContent>
        </Select>
      </Field>
      <div className="users-filter-actions">
        <Button type="button" variant="secondary" onClick={() => setDraft((current) => ({ ...current, status: undefined, team_id: undefined }))}>{ui.clear}</Button>
        <Button type="submit">{copy.apply}</Button>
      </div>
    </form>
  </section>;
}

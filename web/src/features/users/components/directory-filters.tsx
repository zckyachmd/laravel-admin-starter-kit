import { useState } from 'react';
import { ChevronDownIcon, ListFilterIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { DirectoryTeam, UsersQuery } from '../api/users-api';

export function DirectoryFilters({ locale, query, teams, apply }: {
  locale: Locale; query: UsersQuery; teams?: DirectoryTeam[]; apply: (filter: UsersQuery) => void;
}) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<UsersQuery>(query);
  const count = Number(Boolean(query.status)) + Number(Boolean(query.team_id)) + Number(query.sort === 'name_desc');

  return <>
  <div className="users-inline-filters">
    <Select value={query.status ?? 'all'} onValueChange={(status) => apply({ status: status === 'active' || status === 'disabled' ? status : undefined, page: 1 })}>
      <SelectTrigger aria-label={copy.status}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{copy.status}: {copy.all}</SelectItem><SelectItem value="active">{copy.active}</SelectItem><SelectItem value="disabled">{copy.disabled}</SelectItem></SelectContent>
    </Select>
    {teams !== undefined && <Select value={query.team_id ? String(query.team_id) : 'all'}
      onValueChange={(team) => apply({ team_id: teams.find(({ id }) => String(id) === team)?.id, page: 1 })}>
      <SelectTrigger aria-label={ui.teams}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{ui.allTeams}</SelectItem>{teams.map((team) => <SelectItem key={team.id} value={String(team.id)}>{team.name}</SelectItem>)}</SelectContent>
    </Select>}
  </div>
  <Dialog open={open} onOpenChange={(next) => {
    if (next) setDraft(query);
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button variant="secondary"><ListFilterIcon size={16} aria-hidden="true" />{ui.filters}
      {count > 0 && <span className="users-count">{count}</span>}<ChevronDownIcon size={14} aria-hidden="true" />
    </Button></DialogTrigger>
    <DialogContent className="users-dialog" placement="responsive">
      <DialogHeader title={ui.filterTitle} closeLabel={ui.close} />
      <div className="users-dialog-body">
        <DialogDescription className="sr-only">{ui.filterTitle}</DialogDescription>
        <form className="users-status-form" onSubmit={(event) => {
          event.preventDefault();
          apply({ status: draft.status, team_id: draft.team_id, sort: draft.sort, page: 1 });
          setOpen(false);
        }}>
          <Field>
            <FieldLabel htmlFor="directory-status">{copy.status}</FieldLabel>
            <Select value={draft.status ?? 'all'} onValueChange={(status) => setDraft((item) => ({ ...item, status: status === 'active' || status === 'disabled' ? status : undefined }))}>
              <SelectTrigger id="directory-status"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">{copy.all}</SelectItem><SelectItem value="active">{copy.active}</SelectItem><SelectItem value="disabled">{copy.disabled}</SelectItem></SelectContent>
            </Select>
          </Field>
          {teams !== undefined && <Field>
            <FieldLabel htmlFor="directory-team">{ui.teams}</FieldLabel>
            <Select value={draft.team_id ? String(draft.team_id) : 'all'} onValueChange={(team) => setDraft((item) => ({ ...item, team_id: teams.find(({ id }) => String(id) === team)?.id }))}>
              <SelectTrigger id="directory-team"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">{ui.allTeams}</SelectItem>{teams.map((team) => <SelectItem key={team.id} value={String(team.id)}>{team.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>}
          <Field>
            <FieldLabel htmlFor="directory-sort">{ui.sort}</FieldLabel>
            <Select value={draft.sort ?? 'name_asc'} onValueChange={(sort) => setDraft((item) => ({ ...item, sort: sort === 'name_desc' ? sort : undefined }))}>
              <SelectTrigger id="directory-sort"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="name_asc">{ui.ascending}</SelectItem><SelectItem value="name_desc">{ui.descending}</SelectItem></SelectContent>
            </Select>
          </Field>
          <div className="users-dialog-actions">
            <Button variant="secondary" onClick={() => setDraft({})}>{ui.clear}</Button><Button type="submit">{copy.apply}</Button>
          </div>
        </form>
      </div>
    </DialogContent>
  </Dialog>
  </>;
}

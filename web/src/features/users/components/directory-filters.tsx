import { Command } from 'cmdk';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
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
  const [teamOpen, setTeamOpen] = useState(false);
  const teamTrigger = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<UsersQuery>(query);

  return <section id={id} className="users-inline-filters" aria-labelledby={labelId}>
    <h2 id={labelId}>{ui.filterTitle}</h2>
    <form className="users-filter-form" onSubmit={(event) => {
      event.preventDefault();
      apply({ status: draft.status, team_id: draft.team_id, page: 1 });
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
        <Button id={id + '-team'} ref={teamTrigger} type="button" variant="secondary"
          className="users-team-picker-trigger" aria-expanded={teamOpen} aria-controls={teamOpen ? id + '-team-picker' : undefined}
          onClick={() => setTeamOpen((value) => !value)}>
          <span>{teams.find((team) => team.id === draft.team_id)?.name ?? ui.allTeams}</span><ChevronDownIcon size={16} aria-hidden="true" />
        </Button>
        {teamOpen && <Command className="users-team-picker" id={id + '-team-picker'} label={ui.teams}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.stopPropagation(); setTeamOpen(false); teamTrigger.current?.focus(); }
          }}>
          <label><SearchIcon size={16} aria-hidden="true" /><Command.Input autoFocus placeholder={locale === 'id' ? 'Cari tim' : 'Search teams'}
            aria-label={locale === 'id' ? 'Cari tim' : 'Search teams'} autoComplete="off" /></label>
          <Command.List>
            <Command.Empty>{locale === 'id' ? 'Tidak ada tim.' : 'No teams found.'}</Command.Empty>
            {[{ id: undefined, name: ui.allTeams }, ...teams].map((team) =>
              <Command.Item key={team.id ?? 'all'} value={String(team.id ?? 'all')} keywords={[team.name]} onSelect={() => {
                setDraft((current) => ({ ...current, team_id: team.id }));
                setTeamOpen(false);
                teamTrigger.current?.focus();
              }}>
                <span>{team.name}</span>{team.id === draft.team_id && <CheckIcon size={15} aria-hidden="true" />}
              </Command.Item>)}
          </Command.List>
        </Command>}
      </Field>}
      <div className="users-filter-actions">
        <Button type="button" variant="secondary" onClick={() => setDraft((current) => ({ ...current, status: undefined, team_id: undefined }))}>{ui.clear}</Button>
        <Button type="submit">{copy.apply}</Button>
      </div>
    </form>
  </section>;
}

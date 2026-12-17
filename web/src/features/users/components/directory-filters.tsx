import { Command } from 'cmdk';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { DirectoryTeam, UsersQuery } from '../api/users-api';

export function DirectoryFilters({ id, open, locale, query, teams, apply, close }: {
  id: string; open: boolean; locale: Locale; query: UsersQuery; teams?: DirectoryTeam[]; apply: (filter: UsersQuery) => void; close: () => void;
}) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  const labelId = useId();
  const { key: locationKey } = useLocation();
  const [teamPopup, setTeamPopup] = useState<string>();
  const teamOpen = open && teamPopup === locationKey;
  const statusTrigger = useRef<HTMLButtonElement>(null);
  const teamTrigger = useRef<HTMLButtonElement>(null);
  const teamField = useRef<HTMLDivElement>(null);
  type Filter = Pick<UsersQuery, 'status' | 'team_id'>;
  const [pending, setPending] = useState<{ key: string; filter: Filter }>();
  const draft = pending?.key === locationKey ? pending.filter : query;
  const commit = useEffectEvent(apply);

  useEffect(() => {
    if (!pending || pending.key !== locationKey ||
        (pending.filter.status === query.status && pending.filter.team_id === query.team_id)) return;
    const timer = window.setTimeout(() => commit({ ...pending.filter, page: 1 }), 250);
    return () => window.clearTimeout(timer);
  }, [pending, locationKey, query.status, query.team_id]);

  useEffect(() => {
    if (!teamOpen) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !teamField.current?.contains(event.target)) setTeamPopup(undefined);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [teamOpen]);

  function select(filter: Filter) {
    setPending({ key: locationKey, filter });
  }

  return <section id={id} hidden={!open} className="users-inline-filters" aria-labelledby={labelId}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !teamOpen) {
        event.stopPropagation();
        close();
      }
    }}>
    <div className="users-filter-heading">
      <h2 id={labelId}>{ui.filterTitle}</h2>
      {(draft.status !== undefined || draft.team_id !== undefined) &&
        <Button type="button" variant="ghost" onClick={() => {
          setPending(undefined);
          setTeamPopup(undefined);
          apply({ status: undefined, team_id: undefined, page: 1 });
          statusTrigger.current?.focus({ preventScroll: true });
        }}>{ui.clearFilters}</Button>}
    </div>
    <div className="users-filter-form">
      <Field>
        <FieldLabel htmlFor={id + '-status'}>{copy.status}</FieldLabel>
        <Select value={draft.status ?? 'all'} onValueChange={(status) => select({ team_id: draft.team_id, status: status === 'active' || status === 'disabled' ? status : undefined })}>
          <SelectTrigger id={id + '-status'} ref={statusTrigger}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{copy.all}</SelectItem><SelectItem value="active">{copy.active}</SelectItem><SelectItem value="disabled">{copy.disabled}</SelectItem></SelectContent>
        </Select>
      </Field>
      {teams !== undefined && <Field className="users-team-field" ref={teamField} onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setTeamPopup(undefined);
      }}>
        <FieldLabel htmlFor={id + '-team'}>{ui.teams}</FieldLabel>
        <Button id={id + '-team'} ref={teamTrigger} type="button" variant="ghost"
          className="ui-input ui-select-trigger users-team-picker-trigger" aria-expanded={teamOpen} aria-controls={teamOpen ? id + '-team-picker' : undefined}
          onClick={() => setTeamPopup(teamOpen ? undefined : locationKey)}>
          <span>{teams.find((team) => team.id === draft.team_id)?.name ?? ui.allTeams}</span><ChevronDownIcon size={16} aria-hidden="true" />
        </Button>
        {teamOpen && <Command className="users-team-picker" id={id + '-team-picker'} label={ui.teams}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.stopPropagation(); setTeamPopup(undefined); teamTrigger.current?.focus(); }
          }}>
          <label><SearchIcon size={16} aria-hidden="true" /><Command.Input autoFocus placeholder={locale === 'id' ? 'Cari tim' : 'Search teams'}
            aria-label={locale === 'id' ? 'Cari tim' : 'Search teams'} autoComplete="off" /></label>
          <Command.List>
            <Command.Empty>{locale === 'id' ? 'Tidak ada tim.' : 'No teams found.'}</Command.Empty>
            {[{ id: undefined, name: ui.allTeams }, ...teams].map((team) =>
              <Command.Item key={team.id ?? 'all'} value={String(team.id ?? 'all')} keywords={[team.name]} onSelect={() => {
                select({ status: draft.status, team_id: team.id });
                setTeamPopup(undefined);
                teamTrigger.current?.focus();
              }}>
                <span>{team.name}</span>{team.id === draft.team_id && <CheckIcon size={15} aria-hidden="true" />}
              </Command.Item>)}
          </Command.List>
        </Command>}
      </Field>}
    </div>
  </section>;
}

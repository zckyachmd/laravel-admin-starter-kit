import { FunnelXIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { usePortalLocation } from '@/lib/portal-routing';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { SelectField } from '@/components/ui/select-field';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { DirectoryTeam, UsersQuery } from '../api/users-api';

export function DirectoryFilters({ id, open, locale, query, teams, apply, close }: {
  id: string; open: boolean; locale: Locale; query: UsersQuery; teams?: DirectoryTeam[]; apply: (filter: UsersQuery) => void; close: () => void;
}) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  const labelId = useId();
  const { key: locationKey } = usePortalLocation();
  const statusTrigger = useRef<HTMLButtonElement>(null);
  const commitTimer = useRef<number>(undefined);
  type Filter = Pick<UsersQuery, 'status' | 'team_id'>;
  const [pending, setPending] = useState<{ key: string; filter: Filter }>();
  const draft = pending?.key === locationKey ? pending.filter : query;
  const commit = useEffectEvent(apply);

  useEffect(() => {
    if (!pending || pending.key !== locationKey ||
        (pending.filter.status === query.status && pending.filter.team_id === query.team_id)) return;
    const timer = window.setTimeout(() => commit({ ...pending.filter, page: 1 }), 250);
    commitTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [pending, locationKey, query.status, query.team_id]);

  function select(filter: Filter) {
    setPending({ key: locationKey, filter });
  }

  return <section id={id} hidden={!open} className="users-inline-filters" aria-labelledby={labelId}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.stopPropagation();
        close();
      }
    }}>
    <h2 id={labelId} className="sr-only">{ui.filterTitle}</h2>
    {open && <div className="users-filter-controls">
      <div className="users-filter-form">
        <Field>
          <FieldLabel htmlFor={id + '-status'}>{copy.status}</FieldLabel>
          <SelectField nonModal density="compact" id={id + '-status'} triggerRef={statusTrigger} value={draft.status ?? 'all'}
            options={[{ value: 'all', label: copy.all }, { value: 'active', label: copy.active }, { value: 'disabled', label: copy.disabled }]}
            onValueChange={(status) => select({ team_id: draft.team_id, status: status === 'active' || status === 'disabled' ? status : undefined })} />
        </Field>
        {teams !== undefined && <Field>
          <FieldLabel htmlFor={id + '-team'}>{ui.teams}</FieldLabel>
          <SelectField nonModal density="compact" id={id + '-team'} value={String(draft.team_id ?? 'all')}
            options={[{ value: 'all', label: ui.allTeams }, ...teams.map((team) => ({ value: String(team.id), label: team.name }))]}
            search={{ label: locale === 'id' ? 'Cari tim' : 'Search teams', empty: locale === 'id' ? 'Tidak ada tim.' : 'No teams found.' }}
            onValueChange={(team) => select({ status: draft.status, team_id: team === 'all' ? undefined : Number(team) })} />
        </Field>}
      </div>
      {(draft.status !== undefined || draft.team_id !== undefined) && <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" className="users-filter-clear" aria-label={ui.clearFilters} onClick={() => {
              window.clearTimeout(commitTimer.current);
              setPending(undefined);
              apply({ status: undefined, team_id: undefined, page: 1 });
              statusTrigger.current?.focus({ preventScroll: true });
            }}><FunnelXIcon size={17} aria-hidden="true" /></Button>
          </TooltipTrigger>
          <TooltipContent>{ui.clearFilters}</TooltipContent>
        </Tooltip>
      </TooltipProvider>}
    </div>}
  </section>;
}

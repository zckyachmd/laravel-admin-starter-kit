import { Alert, AlertDescription } from '@/components/ui/alert';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldLabel } from '@/components/ui/field';
import type { Locale } from '@/locales';
import { accessRequestCopy } from '@/locales/access-requests';
import { listAccessRequestTeams, type TeamTarget, type TeamTargetPage } from '../api/access-requests-api';

export const maximumRequestedTeams = 10;

export function TeamRequestPicker({ locale, selected, update, revision, disabled }: {
  locale: Locale;
  selected: TeamTarget[];
  update: (teams: TeamTarget[]) => void;
  revision: number;
  disabled: boolean;
}) {
  const t = accessRequestCopy[locale];
  const id = useId();
  const [input, setInput] = useState('');
  const [request, setRequest] = useState({ query: '', page: 1, sequence: 0 });
  const [result, setResult] = useState<{ sequence: number; revision: number; page?: TeamTargetPage }>();
  const current = result?.sequence === request.sequence && result.revision === revision ? result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    listAccessRequestTeams(request.query, request.page, controller.signal).then((page) => {
      if (!controller.signal.aborted) setResult({ sequence: request.sequence, revision, page });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ sequence: request.sequence, revision });
    });
    return () => controller.abort();
  }, [request, revision]);

  function search(query: string, page = 1) {
    setRequest((previous) => ({ query: query.trim(), page, sequence: previous.sequence + 1 }));
  }

  function toggle(team: TeamTarget) {
    if (selected.some((entry) => entry.id === team.id)) update(selected.filter((entry) => entry.id !== team.id));
    else if (selected.length < maximumRequestedTeams && !team.has_pending_request) update([...selected, team]);
  }

  return <div className="grid gap-3">
    <div>
      <FieldLabel htmlFor={id}>{t.teamSearch}</FieldLabel>
      <div className="flex flex-wrap gap-2">
        <input id={id} type="search" className="ui-input min-w-0 flex-1" maxLength={100} value={input} disabled={disabled}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(input); } }} />
        <Button variant="secondary" onClick={() => search(input)} disabled={disabled}>{t.search}</Button>
      </div>
    </div>
    {!current && <p role="status" className="text-sm">{t.checking}</p>}
    {current && !current.page && <Alert variant="destructive"><AlertDescription>{t.teamLoadFailed}</AlertDescription></Alert>}
    {current?.page?.data.length === 0 && <p className="text-sm">{t.teamsEmpty}</p>}
    {current?.page && current.page.data.length > 0 && <>
      <ul className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border p-2">
        {current.page.data.map((team) => {
          const checked = selected.some((entry) => entry.id === team.id);
          const awaiting = team.has_pending_request;
          return <li key={team.id}>
            <label className="flex min-h-10 items-center gap-2 px-1">
              <Checkbox checked={checked} disabled={disabled || awaiting || (!checked && selected.length >= maximumRequestedTeams)} onChange={() => toggle(team)} />
              <span className="min-w-0 wrap-anywhere">{team.name}{awaiting && <span className="ml-2 text-xs">({t.pending})</span>}</span>
            </label>
          </li>;
        })}
      </ul>
      {current.page.meta.last_page > 1 && <div className="flex items-center justify-between gap-2">
        <Button variant="secondary" disabled={disabled || request.page <= 1} onClick={() => search(request.query, request.page - 1)}>{t.previous}</Button>
        <span className="text-sm">{t.page} {request.page} / {current.page.meta.last_page}</span>
        <Button variant="secondary" disabled={disabled || request.page >= current.page.meta.last_page} onClick={() => search(request.query, request.page + 1)}>{t.next}</Button>
      </div>}
    </>}
    {selected.length > 0 && <div className="text-sm">
      <p className="font-medium">{t.selectedTeams} ({selected.length}/{maximumRequestedTeams})</p>
      <ul className="grid gap-1">
        {selected.map((team) => <li className="flex items-center justify-between gap-2" key={team.id}>
          <span className="min-w-0 wrap-anywhere">{team.name}</span>
          <Button variant="ghost" aria-label={`${t.removeTeam}: ${team.name}`} onClick={() => toggle(team)} disabled={disabled}>{t.removeTeam}</Button>
        </li>)}
      </ul>
    </div>}
  </div>;
}

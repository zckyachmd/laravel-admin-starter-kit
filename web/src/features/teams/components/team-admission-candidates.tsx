import { SearchIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import type { Locale } from '@/locales';
import { teamAdmissionCopy } from '@/locales/teams';

export type AdmissionCandidate = operations['searchTeamAdmissionCandidates']['responses'][200]['content']['application/json']['data'][number];

export function TeamAdmissionCandidates({ accountId, teamId, locale, selected, select, clear, disabled, expireSession }: {
  accountId: string; teamId: string; locale: Locale; selected?: AdmissionCandidate; select: (candidate: AdmissionCandidate) => void;
  clear: () => void; disabled: boolean; expireSession: () => void;
}) {
  const t = teamAdmissionCopy[locale];
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; candidates?: AdmissionCandidate[] }>();
  const q = query.trim();
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    if (disabled || selected || q.length < 3) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      api.GET('/api/v1/teams/{team}/users/admission-candidates', { signal: request.signal, cache: 'no-store',
        params: { path: { team: teamId }, query: { q }, header: { 'X-Expected-Account': accountId } } })
        .then(({ data, response }) => {
          if (request.signal.aborted) return;
          if ([401, 409].includes(response.status)) expire();
          setResult({ query: q, candidates: response.ok ? data?.data : undefined });
        }).catch(() => { if (!request.signal.aborted) setResult({ query: q }); });
    }, 260);
    return () => { request.abort(); window.clearTimeout(timer); };
  }, [accountId, teamId, disabled, selected, q]);

  if (selected) return <div className="team-roster-selected-account">
    <span><strong>{selected.name}</strong><span className="ui-muted">{selected.email_hint}</span></span>
    <Button variant="secondary" disabled={disabled} onClick={() => { setQuery(''); setResult(undefined); clear(); }}>{t.changeCandidate}</Button>
  </div>;

  const match = result?.query === q ? result : undefined;
  return <div className="team-roster-recipient">
    <InputGroup><SearchIcon size={16} aria-hidden="true"/>
      <InputGroupInput type="search" value={query} maxLength={100} disabled={disabled}
        aria-label={t.candidateSearch} placeholder={t.candidateSearch} onChange={(event) => setQuery(event.currentTarget.value)}/>
    </InputGroup>
    {match?.candidates?.length ? <ul className="team-roster-recipient-list">{match.candidates.map((candidate) =>
      <li key={candidate.id}><Button variant="ghost" onClick={() => select(candidate)}>
        <span>{candidate.name}</span><span className="ui-muted">{candidate.email_hint}</span>
      </Button></li>)}</ul>
      : <p role="status" className="ui-muted">{q.length < 3 ? t.candidateMinimum : !match ? t.candidateLoading :
        match.candidates ? t.candidateEmpty : t.candidateFailed}</p>}
  </div>;
}

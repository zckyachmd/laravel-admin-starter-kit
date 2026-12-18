import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { SendIcon, UserPlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { TeamAdmissionCandidates, type AdmissionCandidate } from './team-admission-candidates';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { PasswordInput } from '@/components/password-input';
import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import type { Locale } from '@/locales';
import { teamAdmissionCopy } from '@/locales/teams';

type Mode = 'invite' | 'add';
type Capabilities = operations['readTeamAdmission']['responses'][200]['content']['application/json']['data'];

export function TeamAdmission({ team, teamName, accountId, locale, expireSession, refreshMembers, inviteOnly, onInvited }: {
  team: string; teamName?: string; accountId: string; locale: Locale; expireSession: () => void; refreshMembers: () => void; inviteOnly?: boolean; onInvited?: () => void;
}) {
  const text = teamAdmissionCopy[locale];
  const [options, setOptions] = useState<Capabilities>();
  const [attempt, setAttempt] = useState(0);
  const [capabilitiesFailed, setCapabilitiesFailed] = useState(false);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/teams/{team}/users/admission', { signal: controller.signal, params: { path: { team } } })
      .then(({ response, data }) => {
        if (controller.signal.aborted) return;
        if (response.status === 401) expire();
        else if (response.ok && data) setOptions(data.data);
        else if (response.status !== 403 && response.status !== 404) setCapabilitiesFailed(true);
      }).catch(() => {
        if (!controller.signal.aborted) setCapabilitiesFailed(true);
      });
    return () => controller.abort();
  }, [team, attempt]);

  return <>
    {capabilitiesFailed && <Alert variant="warning">
      <AlertDescription>{text.capabilitiesFailed}</AlertDescription>
      <AlertAction><Button variant="ghost" onClick={() => {
        setCapabilitiesFailed(false);
        setAttempt((previous) => previous + 1);
      }}>{text.retry}</Button></AlertAction>
    </Alert>}
    {!inviteOnly && options?.can_add_directly ? <AdmissionDialog mode="add" {...{ team, teamName, accountId, locale, expireSession }} needsTotp={options.requires_totp} canSearch={options.can_search_candidates === true}
      completed={() => { toast.success(text.add.done); refreshMembers(); }}
      unavailable={() => setOptions((previous) => previous && { ...previous, can_add_directly: false, can_invite: false })} />
      : options?.can_invite && <AdmissionDialog mode="invite" {...{ team, teamName, accountId, locale, expireSession }} needsTotp={options.requires_totp} canSearch={options.can_search_candidates === true}
        completed={() => { toast.success(text.invite.done); onInvited?.(); }} />}
  </>;
}

function AdmissionDialog({ mode, team, teamName, accountId, locale, needsTotp, canSearch, expireSession, completed, unavailable }: {
  mode: Mode; team: string; teamName?: string; accountId: string; locale: Locale; needsTotp: boolean; canSearch: boolean;
  expireSession: () => void; completed: () => void; unavailable?: () => void;
}) {
  const text = teamAdmissionCopy[locale];
  const copy = text[mode];
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<keyof Pick<typeof text, 'unavailable' | 'invalid' | 'failed' | 'target'>>();
  const [requestTotp, setRequestTotp] = useState(false);
  const [email, setEmail] = useState('');
  const [candidate, setCandidate] = useState<AdmissionCandidate>();
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || (canSearch && !candidate)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = {
      ...(canSearch && candidate ? { candidate_id: candidate.id } : { email: String(fields.get('email') ?? '').trim() }),
      password: String(fields.get('password') ?? ''),
      ...(needsTotp || requestTotp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}),
    };
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const header = { ...await csrfHeaders(signal), 'X-Expected-Account': accountId };
      const path = mode === 'invite' ? '/api/v1/teams/{team}/users/invitations' : '/api/v1/teams/{team}/users/admissions';
      const { response, error: invalid } = await api.POST(path, { body, params: { path: { team }, header }, signal });
      if (signal.aborted) return;
      if (response.ok) { completed(); setOpen(false); setCandidate(undefined); setEmail(''); return; }
      if (response.status === 401) { expireSession(); return; }
      if (response.status === 422 && invalid && 'errors' in invalid && invalid.errors?.totp_code) setRequestTotp(true);
      if (response.status === 403 && unavailable) { setError('unavailable'); return; }
      setError(response.status === 404 && mode === 'add' ? 'target' : [403, 404].includes(response.status) ? 'unavailable' : response.status === 422 ? 'invalid' : 'failed');
    } catch {
      if (!signal.aborted) setError('failed');
    } finally {
      for (const name of ['password', 'totp_code']) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement) field.value = '';
      }
      if (!signal.aborted) { request.current = undefined; setBusy(false); }
    }
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (busy) return;
    setOpen(next);
    if (!next && error === 'unavailable') unavailable?.();
    setError(undefined);
    setRequestTotp(false);
    if (!next) { setEmail(''); setCandidate(undefined); }
  }}>
    <DialogTrigger asChild><Button className="team-roster-admission">
      {mode === 'invite' ? <SendIcon size={16} aria-hidden="true"/> : <UserPlusIcon size={16} aria-hidden="true"/>}{copy.title}
    </Button></DialogTrigger>
    <DialogContent placement="responsive" size="proof" onPointerDownOutside={(event) => event.preventDefault()}>
      <DialogHeader title={teamName ? `${copy.title} · ${teamName}` : copy.title} closeLabel={text.cancel} />
      <form className="users-dialog-body users-status-form" onSubmit={submit}>
        <DialogDescription>{copy.description}</DialogDescription>
        {canSearch ? <TeamAdmissionCandidates accountId={accountId} teamId={team} locale={locale} selected={candidate}
          disabled={busy} select={setCandidate} clear={() => setCandidate(undefined)} expireSession={expireSession}/>
          : <label className="ui-field"><span>{text.email}</span><input className="ui-input" type="email" name="email" maxLength={254} value={email} onChange={(event) => setEmail(event.currentTarget.value)} required disabled={busy} /></label>}
        {(!canSearch || candidate) && <>
        <label className="ui-field"><span>{text.password}</span><PasswordInput locale={locale} name="password" autoComplete="current-password" required disabled={busy} /></label>
        {(needsTotp || requestTotp) && <label className="ui-field"><span>{text.code}</span>
          <input className="ui-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required disabled={busy} />
        </label>}</>}
        {error && <Alert variant="destructive"><AlertDescription>{text[error]}</AlertDescription></Alert>}
        <div className="users-dialog-actions">
          <Button variant="secondary" type="button" onClick={() => {
            setEmail(''); setCandidate(undefined); setOpen(false); if (error === 'unavailable') unavailable?.(); setError(undefined); setRequestTotp(false);
          }} disabled={busy}>{text.cancel}</Button>
          <Button type="submit" disabled={busy || (canSearch && !candidate)}>{busy ? text.busy : copy.title}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

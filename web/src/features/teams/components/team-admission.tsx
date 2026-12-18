import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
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

export function TeamAdmission({ team, teamName, locale, expireSession, refreshMembers }: {
  team: string; teamName?: string; locale: Locale; expireSession: () => void; refreshMembers: () => void;
}) {
  const text = teamAdmissionCopy[locale];
  const [options, setOptions] = useState<Capabilities>();
  const [attempt, setAttempt] = useState(0);
  const [capabilitiesFailed, setCapabilitiesFailed] = useState(false);
  const [feedback, setFeedback] = useState<Mode>();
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
    {(options?.can_invite || options?.can_add_directly) && <div className="flex flex-wrap gap-2">
      {options.can_invite && <AdmissionDialog mode="invite" {...{team, teamName, locale, expireSession}} needsTotp={options.requires_totp}
        completed={() => setFeedback('invite')} />}
      {options.can_add_directly && <AdmissionDialog mode="add" {...{team, teamName, locale, expireSession}} needsTotp={options.requires_totp}
        completed={() => { setFeedback('add'); refreshMembers(); }}
        unavailable={() => setOptions((previous) => previous && { ...previous, can_add_directly: false })} />}
    </div>}
    {feedback && <Alert role="status" variant="success" autoDismiss><AlertDescription>{text[feedback].done}</AlertDescription></Alert>}
  </>;
}

function AdmissionDialog({ mode, team, teamName, locale, needsTotp, expireSession, completed, unavailable }: {
  mode: Mode; team: string; teamName?: string; locale: Locale; needsTotp: boolean;
  expireSession: () => void; completed: () => void; unavailable?: () => void;
}) {
  const text = teamAdmissionCopy[locale];
  const copy = text[mode];
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<keyof Pick<typeof text, 'unavailable' | 'invalid' | 'failed' | 'target'>>();
  const [requestTotp, setRequestTotp] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = {
      email: String(fields.get('email') ?? '').trim(),
      password: String(fields.get('password') ?? ''),
      ...(needsTotp || requestTotp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}),
    };
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const header = await csrfHeaders(signal);
      const path = mode === 'invite' ? '/api/v1/teams/{team}/users/invitations' : '/api/v1/teams/{team}/users/admissions';
      const { response, error: invalid } = await api.POST(path, { body, params: { path: { team }, header }, signal });
      if (signal.aborted) return;
      if (response.ok) { completed(); setOpen(false); return; }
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
  }}>
    <DialogTrigger asChild><Button variant={mode === 'invite' ? 'default' : 'secondary'}>{copy.title}</Button></DialogTrigger>
    <DialogContent placement="responsive" className="max-w-md">
      <DialogHeader title={teamName ? `${copy.title} · ${teamName}` : copy.title} closeLabel={text.cancel} />
      <DialogDescription className="text-sm">{copy.description}</DialogDescription>
      <form className="grid gap-3" onSubmit={submit}>
        <label className="ui-field"><span>{text.email}</span><input className="ui-input" type="email" name="email" maxLength={254} required disabled={busy} /></label>
        <label className="ui-field"><span>{text.password}</span><PasswordInput locale={locale} name="password" autoComplete="current-password" required disabled={busy} /></label>
        {(needsTotp || requestTotp) && <label className="ui-field"><span>{text.code}</span>
          <input className="ui-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required disabled={busy} />
        </label>}
        {error && <Alert variant="destructive"><AlertDescription>{text[error]}</AlertDescription></Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" type="button" onClick={() => {
            setOpen(false); if (error === 'unavailable') unavailable?.(); setError(undefined); setRequestTotp(false);
          }} disabled={busy}>{text.cancel}</Button>
          <Button type="submit" disabled={busy}>{busy ? text.busy : copy.title}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

import { ArrowRightLeftIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PasswordInput } from '@/components/password-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { DirectoryTimestamp, useDirectoryTimestampFormat } from '@/features/users/lib/directory-timestamps';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { teamAdmissionCopy, teamOwnershipCopy } from '@/locales/teams';
import { acceptTeamOwnership, readTeamOwnership, requestTeamOwnership, type TeamOwnership } from '../api/team-owner-api';
import { listTeamUsers, type TeamRosterMember } from '../api/team-directory-api';

export function useTeamOwnership(teamId: string, readOnly: boolean, expireSession: () => void) {
  const [ownership, setOwnership] = useState<TeamOwnership>();
  const [revision, setRevision] = useState(0);
  const expire = useEffectEvent(expireSession);
  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    readTeamOwnership(teamId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setOwnership(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted && cause instanceof ApiHttpError && cause.status === 401) expire();
    });
    return () => controller.abort();
  }, [teamId, readOnly, revision]);
  return {
    ownership: readOnly ? undefined : ownership,
    setOwnership,
    reloadOwnership: () => { setOwnership(undefined); setRevision((value) => value + 1); },
  };
}

export function TeamOwnershipControls({ ownership, setOwnership, reloadOwnership, teamId, accountId, teamName, locale, expireSession, refresh, surface }: {
  ownership?: TeamOwnership; setOwnership: (value: TeamOwnership) => void; reloadOwnership: () => void;
  teamId: string; accountId: string; teamName?: string; locale: Locale; expireSession: () => void; refresh: () => void; surface?: 'actions' | 'pending';
}) {
  const t = teamOwnershipCopy[locale];
  const [dialog, setDialog] = useState<'request' | 'accept'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const format = useDirectoryTimestampFormat(locale);

  if (!ownership || (!ownership.pending && !(ownership.can_start && ownership.owner && teamName))) return null;
  return <>
    {surface !== 'pending' && ownership.can_start && ownership.owner && teamName && !ownership.pending && <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="secondary" ref={trigger} className="team-roster-team-actions">
        {t.actions}<ChevronDownIcon size={15} aria-hidden="true"/>
      </Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuItem className="team-roster-action" onSelect={() => setDialog('request')}>
        <ArrowRightLeftIcon size={16} aria-hidden="true"/>{t.transfer}
      </DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>}
    {surface !== 'actions' && ownership.pending && <div className="team-roster-pending">
      <Badge variant="outline">{t.pending}</Badge>
      <span>{ownership.pending.recipient.name}</span>
      <span className="ui-muted">{t.expires} <DirectoryTimestamp value={ownership.pending.expires_at} locale={locale} format={format}/></span>
      {ownership.pending.can_accept && <Button variant="secondary" ref={trigger} onClick={() => setDialog('accept')}>{t.accept}</Button>}
    </div>}
    {dialog && <HandoffDialog mode={dialog} {...{ ownership, teamId, accountId, teamName, locale, expireSession }}
      restoreFocus={() => trigger.current?.focus({ preventScroll: true })} close={() => setDialog(undefined)}
      requested={(value) => { setDialog(undefined); setOwnership(value); toast.success(t.sent); }}
      accepted={() => { setDialog(undefined); reloadOwnership(); refresh(); toast.success(t.accepted); }}
      unavailable={() => { setDialog(undefined); reloadOwnership(); toast.error(t.unavailable); }}/>}
  </>;
}

function HandoffDialog({ mode, ownership, teamId, accountId, teamName, locale, expireSession, restoreFocus, close, requested, accepted, unavailable }: {
  mode: 'request' | 'accept'; ownership: TeamOwnership; teamId: string; accountId: string; teamName?: string; locale: Locale;
  expireSession: () => void; restoreFocus: () => void; close: () => void; requested: (value: TeamOwnership) => void;
  accepted: () => void; unavailable: () => void;
}) {
  const t = teamOwnershipCopy[locale];
  const proofCopy = teamAdmissionCopy[locale];
  const uid = useId();
  const [recipient, setRecipient] = useState<TeamRosterMember>();
  const [review, setReview] = useState(mode === 'accept');
  const [confirmed, setConfirmed] = useState('');
  const reviewBody = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (review && mode === 'request') reviewBody.current?.focus({ preventScroll: true }); }, [review, mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || request.current) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    const proof = { password: String(input.get('password') ?? ''), ...(ownership.requires_totp ? { totp_code: String(input.get('totp_code') ?? '') } : {}) };
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'request' && recipient && teamName && confirmed === teamName) {
        const next = await requestTeamOwnership(teamId, accountId, { recipient_id: recipient.id, confirmation: confirmed, ...proof }, controller.signal);
        if (!controller.signal.aborted) requested(next);
      } else if (mode === 'accept' && ownership.pending?.can_accept) {
        await acceptTeamOwnership(teamId, accountId, ownership.pending.id, proof, controller.signal);
        if (!controller.signal.aborted) accepted();
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiHttpError && cause.status === 401) expireSession();
      else if (cause instanceof ApiHttpError && [403, 404, 409].includes(cause.status)) unavailable();
      else setError(cause instanceof ApiHttpError && cause.status === 422 ? t.invalid : t.failed);
    } finally {
      for (const name of ['password', 'totp_code']) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement) field.value = '';
      }
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !request.current) close(); }}>
    <DialogContent placement="responsive" size={review ? 'proof' : 'compact'} onPointerDownOutside={(event) => event.preventDefault()}
      onEscapeKeyDown={(event) => { if (request.current) event.preventDefault(); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader title={mode === 'accept' ? t.accept : review ? t.confirm : t.transfer} closeLabel={proofCopy.cancel} />
      <div className="users-dialog-body">
        <DialogDescription>{mode === 'accept' ? t.acceptCopy : review ? t.confirmCopy : t.choose}</DialogDescription>
        {!review ? <>
          <TransferRecipientPicker teamId={teamId} accountId={accountId} ownerId={ownership.owner?.id} locale={locale} recipient={recipient}
            onSelect={setRecipient} expireSession={expireSession}/>
          <div className="users-dialog-actions"><Button variant="secondary" onClick={close}>{proofCopy.cancel}</Button>
            <Button disabled={!recipient} onClick={() => setReview(true)}>{t.review}</Button>
          </div>
        </> : <form ref={reviewBody} tabIndex={-1} className="users-status-form" onSubmit={(event) => void submit(event)}>
          <dl className="users-details team-roster-ownership-details">
            {ownership.owner && <div><dt>{t.owner}</dt><dd>{ownership.owner.name}</dd></div>}
            {(recipient || ownership.pending) && <div><dt>{t.recipient}</dt><dd>{recipient?.name ?? ownership.pending?.recipient.name}</dd></div>}
          </dl>
          {mode === 'request' && teamName && <Field><FieldLabel htmlFor={uid + '-team'}>{t.confirmName(teamName)}</FieldLabel>
            <input id={uid + '-team'} className="ui-input" value={confirmed} required disabled={busy} onChange={(event) => setConfirmed(event.currentTarget.value)}/>
          </Field>}
          <Field><FieldLabel htmlFor={uid + '-password'}>{proofCopy.password}</FieldLabel>
            <PasswordInput locale={locale} id={uid + '-password'} name="password" autoComplete="current-password" required disabled={busy}/>
          </Field>
          {ownership.requires_totp && <Field><FieldLabel htmlFor={uid + '-totp'}>{proofCopy.code}</FieldLabel>
            <input id={uid + '-totp'} className="ui-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" disabled={busy} required/>
          </Field>}
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <div className="users-dialog-actions" data-slot="dialog-footer">
            <Button variant="secondary" disabled={busy} onClick={close}>{proofCopy.cancel}</Button>
            {mode === 'request' && <Button variant="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(''); setError(undefined); }}>{t.back}</Button>}
            <Button type="submit" data-dialog-primary disabled={busy || (mode === 'request' && confirmed !== teamName)} aria-busy={busy}>
              {mode === 'accept' ? t.accept : t.submit}
            </Button>
          </div>
        </form>}
      </div>
    </DialogContent>
  </Dialog>;
}

function TransferRecipientPicker({ teamId, accountId, ownerId, locale, recipient, onSelect, expireSession }: {
  teamId: string; accountId: string; ownerId?: string; locale: Locale; recipient?: TeamRosterMember;
  onSelect: (value: TeamRosterMember) => void; expireSession: () => void;
}) {
  const t = teamOwnershipCopy[locale];
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<{ q: string; data?: TeamRosterMember[] }>();
  const q = query.trim();
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      listTeamUsers(teamId, { q: q || undefined, page: 1, per_page: 25 }, controller.signal).then((page) => {
        if (!controller.signal.aborted) setOptions({ q, data: page.data.filter(({ id }) => id !== accountId && id !== ownerId) });
      }).catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiHttpError && cause.status === 401) expire();
        setOptions({ q });
      });
    }, 240);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [teamId, accountId, ownerId, q]);

  const current = options?.q === q ? options : undefined;
  return <div className="team-roster-recipient">
    <InputGroup><SearchIcon size={16} aria-hidden="true"/><InputGroupInput type="search" value={query} maxLength={100}
      aria-label={t.search} placeholder={t.search} onChange={(event) => setQuery(event.currentTarget.value)}/></InputGroup>
    {!current || !current.data?.length ? <p role="status" className="ui-muted">{!current ? t.loading : current.data ? t.empty : t.failedSearch}</p>
      : <ul className="team-roster-recipient-list">{current.data.map((member) => <li key={member.id}><Button variant="ghost"
        aria-pressed={member.id === recipient?.id} onClick={() => onSelect(member)}>
        <span>{member.name}</span><span className="ui-muted">{member.email}</span>
      </Button></li>)}</ul>}
  </div>;
}

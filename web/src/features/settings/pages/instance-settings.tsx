import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import type { Locale } from '@/locales';
import { readInstanceSettings, SettingsWriteError, updateInstanceSettings, type InstanceSettings } from '../api/settings-api';
import { settingsCopy } from '@/locales/settings';

const roleSwitches = ['role_definitions', 'role_assignments'] as const;
const settingKeys = [...roleSwitches, 'team_invitations', 'team_direct_add'] as const;
type SettingKey = typeof settingKeys[number];
type RoleSettingKey = typeof roleSwitches[number];
type MembershipMode = 'direct' | 'invite';
type Changes = Partial<Record<SettingKey, boolean>>;
type PageError = 'failed' | 'forbidden' | 'unavailablePage';
type WriteError = 'writeFailed' | 'forbidden' | 'unavailablePage' | 'stale' | 'badPassword' | 'badTotp' | 'conflict';

export function changedSettings(settings: InstanceSettings['settings'], draft: Changes): Changes {
  const changed: Changes = Object.fromEntries(settingKeys.flatMap((key) => {
    const value = draft[key];
    return settings[key].available && value !== undefined && settings[key].enabled !== value ? [[key, value]] : [];
  }));
  // Apply both available backing keys when switching to invitations, even if one matched the read snapshot.
  if (draft.team_direct_add === false && draft.team_invitations === true
    && (changed.team_direct_add !== undefined || changed.team_invitations !== undefined)) {
    if (settings.team_direct_add.available) changed.team_direct_add = false;
    if (settings.team_invitations.available) changed.team_invitations = true;
  }
  return changed;
}

export function membershipMode(settings: InstanceSettings['settings'], draft: Changes = {}): MembershipMode | '' {
  if (draft.team_direct_add ?? settings.team_direct_add.enabled) return settings.team_direct_add.available ? 'direct' : '';
  if (settings.team_invitations.available && (draft.team_invitations ?? settings.team_invitations.enabled)) return 'invite';
  return '';
}

export function setMembershipMode(settings: InstanceSettings['settings'], previous: Changes, mode: MembershipMode): Changes {
  const roleChanges = { ...previous };
  delete roleChanges.team_direct_add;
  delete roleChanges.team_invitations;
  if (mode === 'direct' && settings.team_direct_add.available) return { ...roleChanges, team_direct_add: true };
  if (mode === 'invite' && settings.team_invitations.available && (settings.team_direct_add.available || !settings.team_direct_add.enabled)) {
    return { ...roleChanges, team_direct_add: false, team_invitations: true };
  }
  return previous;
}

export function InstanceSettingsPage({ locale, expireSession }: { locale: Locale; expireSession: () => void }) {
  const t = settingsCopy[locale];
  const [data, setData] = useState<InstanceSettings>();
  const [draft, setDraft] = useState<Changes>({});
  const [error, setError] = useState<PageError>();
  const [attempt, setAttempt] = useState(0);
  const [review, setReview] = useState<Changes>();
  const [saved, setSaved] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const controller = new AbortController();
    readInstanceSettings(controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      const status = reason instanceof ApiHttpError ? reason.status : undefined;
      if (status === 401) expire();
      else setError(status === 403 ? 'forbidden' : status === 404 ? 'unavailablePage' : 'failed');
    });
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setData(undefined);
    setDraft({});
    setError(undefined);
    setReview(undefined);
    setSaved(false);
    setAttempt((old) => old + 1);
  }

  const changes = data ? changedSettings(data.settings, draft) : {};
  return <>
    <h1 className="ui-title">{t.title}</h1>
    <p className="ui-muted">{t.description}</p>
    {!data && !error && <p className="mt-4" role="status">{t.loading}</p>}
    {error && <Alert variant="destructive" className="mt-4">
      <AlertDescription>{t[error]}</AlertDescription>
      {error === 'failed' && <AlertAction><Button variant="secondary" onClick={reload}>{t.retry}</Button></AlertAction>}
    </Alert>}
    {data && <section className="ui-panel mt-5" aria-label={t.title}>
      <SettingsSwitches settings={data.settings} draft={draft} locale={locale} change={(key, value) => {
        setSaved(false);
        setDraft((old) => ({ ...old, [key]: value }));
      }} changeMembership={(mode) => {
        setSaved(false);
        setDraft((old) => setMembershipMode(data.settings, old, mode));
      }} />
      {saved && <Alert role="status" variant="success" autoDismiss className="mt-3"><AlertDescription>{t.done}</AlertDescription></Alert>}
      <div className="mt-4 flex justify-end">
        <Button ref={trigger} disabled={!Object.keys(changes).length} onClick={() => setReview(changes)}>{t.save}</Button>
      </div>
    </section>}
    {review && data && <SettingsProofDialog locale={locale} settings={data.settings} changes={review} requiresTotp={data.requires_totp}
      expireSession={expireSession} reload={reload} close={() => { setReview(undefined); requestAnimationFrame(() => trigger.current?.focus()); }}
      onSaved={(updated) => { setData(updated); setDraft({}); setSaved(true); setReview(undefined); }} />}
  </>;
}

export function SettingsSwitches({ settings, draft, locale, change, changeMembership }: {
  settings: InstanceSettings['settings']; draft: Changes; locale: Locale;
  change: (name: RoleSettingKey, enabled: boolean) => void; changeMembership: (mode: MembershipMode) => void;
}) {
  const t = settingsCopy[locale];
  const id = useId();
  const directAvailable = settings.team_direct_add.available;
  const inviteAvailable = settings.team_invitations.available && (directAvailable || !settings.team_direct_add.enabled);
  const available = directAvailable || inviteAvailable;
  const mode = membershipMode(settings, draft);
  return <ul className="divide-y divide-[var(--line)]">
    <li className="grid gap-3 pb-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] sm:items-center sm:gap-4">
      <div className="min-w-0">
        <label className="font-semibold" htmlFor={`${id}-membership`}>{t.membership}</label>
        <p id={`${id}-membership-help`} className="text-sm">{t.membershipHelp}{!available && <> {t.unavailable}</>}</p>
      </div>
      <select className="ui-input w-full min-w-0" id={`${id}-membership`} aria-describedby={`${id}-membership-help`}
        value={mode} disabled={!available} onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === 'direct' || value === 'invite') changeMembership(value);
        }}>
        <option value="" disabled>{available ? t.membershipNone : t.membershipUnavailable}</option>
        {directAvailable && <option value="direct">{t.membershipDirect}</option>}
        {inviteAvailable && <option value="invite">{t.membershipInvite}</option>}
      </select>
    </li>
    {roleSwitches.map((key) => {
      const item = settings[key];
      return <li key={key} className="grid grid-cols-[1fr_auto] items-start gap-4 py-4">
        <div className="min-w-0">
          <label className="font-semibold" htmlFor={`${id}-${key}`}>{item.labels[locale].name}</label>
          <p id={`${id}-${key}-help`} className="text-sm">{item.labels[locale].description}{!item.available && <> {t.unavailable}</>}</p>
        </div>
        <Switch id={`${id}-${key}`} aria-describedby={`${id}-${key}-help`}
          checked={item.available ? (draft[key] ?? item.enabled) : item.enabled}
          disabled={!item.available} onChange={(event) => change(key, event.currentTarget.checked)}
          className="mt-1" />
      </li>;
    })}
  </ul>;
}

export function SettingsProofSummary({ locale, settings, changes }: {
  locale: Locale; settings: InstanceSettings['settings']; changes: Changes;
}) {
  const t = settingsCopy[locale];
  const mode = membershipMode(settings, changes);
  const changedMembership = changes.team_direct_add !== undefined || changes.team_invitations !== undefined;
  return <ul className="grid gap-2">
    {changedMembership && <li>{t.membership}:{' '}
      <span className="font-semibold">{mode === 'direct' ? t.membershipDirect : mode === 'invite' ? t.membershipInvite : t.membershipNone}</span>
    </li>}
    {roleSwitches.map((key) => changes[key] === undefined ? null : <li key={key}>
      {settings[key].labels[locale].name}: <span className="font-semibold">{changes[key] ? t.on : t.off}</span>
    </li>)}
  </ul>;
}

export function SettingsProofDialog({ locale, settings, changes, requiresTotp, close, reload, expireSession, onSaved }: {
  locale: Locale; settings: InstanceSettings['settings']; changes: Changes; requiresTotp: boolean; close: () => void; reload: () => void;
  expireSession: () => void; onSaved: (settings: InstanceSettings) => void;
}) {
  const t = settingsCopy[locale];
  const current = useRef<AbortController>(null);
  const description = useId();
  const passwordId = useId();
  const passwordField = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<WriteError>();
  const [needsTotp, setNeedsTotp] = useState(requiresTotp);
  const blocked = error === 'forbidden' || error === 'unavailablePage' || error === 'writeFailed' || error === 'conflict';

  useEffect(() => () => current.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || current.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const request = new AbortController();
    current.current = request;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await updateInstanceSettings({ settings: changes, password: String(fields.get('password') ?? ''),
        ...(needsTotp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}) }, request.signal);
      if (!request.signal.aborted) onSaved(saved);
    } catch (reason) {
      if (request.signal.aborted) return;
      const status = reason instanceof ApiHttpError ? reason.status : undefined;
      if (status === 401) { expireSession(); return; }
      if (reason instanceof SettingsWriteError && reason.field === 'totp_code') { setNeedsTotp(true); setError('badTotp'); }
      else if (reason instanceof SettingsWriteError && reason.field === 'password') setError('badPassword');
      else setError(status === 403 ? 'forbidden' : status === 404 ? 'unavailablePage' : status === 409 || status === 422 ? 'conflict' : status === 419 ? 'stale' : 'writeFailed');
    } finally {
      form.reset();
      if (!request.signal.aborted) { current.current = null; setSaving(false); }
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !current.current) close(); }}>
    <DialogContent placement="responsive" aria-describedby={description} className="max-w-lg"
      onInteractOutside={(event) => event.preventDefault()}
      onOpenAutoFocus={(event) => { if (passwordField.current) { event.preventDefault(); passwordField.current.focus(); } }}
      onCloseAutoFocus={(event) => event.preventDefault()}>
      <DialogHeader title={t.proof} closeLabel={t.cancel} />
      <div className="grid gap-4 px-[var(--dialog-gutter)] pb-[var(--dialog-gutter)]">
        <DialogDescription id={description}>{t.proofHint}</DialogDescription>
        <SettingsProofSummary {...{ locale, settings, changes }} />
        <form className="grid min-w-0 gap-4" onSubmit={(event) => void submit(event)} aria-busy={saving}>
          <div className="grid min-w-0 gap-1">
            <label htmlFor={passwordId}>{t.password}</label>
            <PasswordInput ref={passwordField} id={passwordId} locale={locale} name="password" autoComplete="current-password" required disabled={saving || blocked} />
          </div>
          {needsTotp && <label className="grid min-w-0 gap-1"><span>{t.totp}</span>
            <input className="ui-input w-full min-w-0" name="totp_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving || blocked} /></label>}
          {error && <Alert variant="destructive"><AlertDescription>{t[error]}</AlertDescription></Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={saving}>{t.cancel}</Button>
            {blocked ? <Button variant="secondary" onClick={reload}>{t.retry}</Button> : <Button type="submit" disabled={saving}>{saving ? t.saving : t.submit}</Button>}
          </div>
        </form>
      </div>
    </DialogContent>
  </Dialog>;
}

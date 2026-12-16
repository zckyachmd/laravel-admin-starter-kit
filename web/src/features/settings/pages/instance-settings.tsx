import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { Locale } from '@/locales';
import { readInstanceSettings, SettingsWriteError, updateInstanceSettings, type InstanceSettings } from '../api/settings-api';
import { settingsCopy } from '@/locales/settings';

export const switches = ['role_definitions', 'role_assignments', 'team_invitations', 'team_direct_add'] as const;
type SettingKey = typeof switches[number];
type Changes = Partial<Record<SettingKey, boolean>>;
type PageError = 'failed' | 'forbidden' | 'unavailablePage';
type WriteError = 'writeFailed' | 'forbidden' | 'unavailablePage' | 'stale' | 'badPassword' | 'badTotp' | 'conflict';

export function changedSettings(settings: InstanceSettings['settings'], draft: Changes): Changes {
  return Object.fromEntries(switches.flatMap((key) => {
    const value = draft[key];
    return settings[key].available && value !== undefined && settings[key].enabled !== value ? [[key, value]] : [];
  }));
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
      }} />
      {saved && <Alert role="status" variant="success" autoDismiss className="mt-3"><AlertDescription>{t.done}</AlertDescription></Alert>}
      <div className="mt-4 flex justify-end">
        <Button ref={trigger} disabled={!Object.keys(changes).length} onClick={() => setReview(changes)}>{t.save}</Button>
      </div>
    </section>}
    {review && data && <SettingsProofDialog locale={locale} settings={data.settings} changes={review} requiresTotp={data.requires_totp}
      expireSession={expireSession} reload={reload} close={() => { setReview(undefined); trigger.current?.focus(); }}
      onSaved={(updated) => { setData(updated); setDraft({}); setSaved(true); setReview(undefined); }} />}
  </>;
}

export function SettingsSwitches({ settings, draft, locale, change }: {
  settings: InstanceSettings['settings']; draft: Changes; locale: Locale; change: (name: SettingKey, enabled: boolean) => void;
}) {
  const t = settingsCopy[locale];
  const id = useId();
  return <ul className="divide-y divide-[var(--line)]">{switches.map((key) => {
    const item = settings[key];
    if ((key === 'team_direct_add' || key === 'team_invitations') && !item.available) return null;
    return <li key={key} className="grid grid-cols-[1fr_auto] items-start gap-4 py-4 first:pt-0">
      <div className="min-w-0">
        <label className="font-semibold" htmlFor={`${id}-${key}`}>{item.labels[locale].name}</label>
        <p id={`${id}-${key}-help`} className="text-sm">{item.labels[locale].description}{!item.available && <> {t.unavailable}</>}</p>
      </div>
      <Switch id={`${id}-${key}`} aria-describedby={`${id}-${key}-help`}
        checked={item.available ? (draft[key] ?? item.enabled) : item.enabled}
        disabled={!item.available} onChange={(event) => change(key, event.currentTarget.checked)}
        className="mt-1" />
    </li>;
  })}</ul>;
}

export function SettingsProofDialog({ locale, settings, changes, requiresTotp, close, reload, expireSession, onSaved }: {
  locale: Locale; settings: InstanceSettings['settings']; changes: Changes; requiresTotp: boolean; close: () => void; reload: () => void;
  expireSession: () => void; onSaved: (settings: InstanceSettings) => void;
}) {
  const t = settingsCopy[locale];
  const element = useRef<HTMLDialogElement>(null);
  const current = useRef<AbortController>(null);
  const heading = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<WriteError>();
  const [needsTotp, setNeedsTotp] = useState(requiresTotp);
  const blocked = error === 'forbidden' || error === 'unavailablePage' || error === 'writeFailed' || error === 'conflict';

  useEffect(() => {
    const dialog = element.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { current.current?.abort(); if (dialog?.open) dialog.close(); };
  }, []);

  function closeDialog() {
    element.current?.close();
    close();
  }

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

  return <dialog ref={element} aria-labelledby={heading} onCancel={(event) => { event.preventDefault(); if (!saving) closeDialog(); }}
    className="ui-panel m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto text-[var(--text)] backdrop:bg-[var(--native-dialog-backdrop)]">
    <h2 id={heading}>{t.proof}</h2>
    <ul className="my-3 grid gap-2">{switches.map((key) => changes[key] === undefined ? null : <li key={key}>
      {settings[key].labels[locale].name}: <span className="font-semibold">{changes[key] ? t.on : t.off}</span>
    </li>)}</ul>
    <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-1">
        <label htmlFor="settings-proof-password">{t.password}</label>
        <PasswordInput id="settings-proof-password" locale={locale} name="password" autoComplete="current-password" required disabled={saving || blocked} />
      </div>
      {needsTotp && <label className="grid gap-1"><span>{t.totp}</span>
        <input className="ui-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving || blocked} /></label>}
      {error && <Alert variant="destructive"><AlertDescription>{t[error]}</AlertDescription></Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={closeDialog} disabled={saving}>{t.cancel}</Button>
        {blocked ? <Button variant="secondary" onClick={reload}>{t.retry}</Button> : <Button type="submit" disabled={saving}>{saving ? t.saving : t.submit}</Button>}
      </div>
    </form>
  </dialog>;
}

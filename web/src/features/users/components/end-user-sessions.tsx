import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PasswordInput } from '@/components/password-input';
import { SecurityActionDialog, SecurityActionImpact, SecurityRowAction } from './security-action-dialog';
import { Button } from '@/components/ui/button';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { endUserSessions, type SessionControl } from '../api/user-session-control-api';

const copy = {
  en: {
    action: 'End all sessions', label: 'Sessions', devices: 'Sessions on devices', active: 'Active sessions', identity: 'Confirm your identity before ending the sessions.', unavailableCount: 'Active session count unavailable', empty: 'No active sessions', count: (n: string, single: boolean) => n + (single ? ' active session' : ' active sessions'),
    prompt: 'This signs the user out on all devices, including remembered sign-ins. Their account, password, passkeys and authenticator settings stay unchanged.',
    cancel: 'Cancel', close: 'Close', password: 'Your current password', code: 'Your authenticator code',
    reason: 'Reason (optional)', pending: 'Ending sessions…', success: (count: string) => count === '0' ? 'No sessions needed to be ended.' : 'Sessions ended: ' + count,
    forbidden: 'You cannot end sessions for this user.', changed: 'Access or the active account changed. Close this dialog and check again.',
    invalid: 'Check your password, authenticator code and optional reason.', unavailable: 'Safe session sign-out is currently unavailable.',
    failed: 'Could not confirm whether the sessions ended. Check before trying again.',
  },
  id: {
    action: 'Akhiri semua sesi', label: 'Sesi', devices: 'Sesi di perangkat', active: 'Sesi aktif', identity: 'Konfirmasi identitasmu sebelum mengakhiri sesi.', unavailableCount: 'Jumlah sesi aktif tidak tersedia', empty: 'Tidak ada sesi aktif', count: (n: string) => n + ' sesi aktif',
    prompt: 'Pengguna akan keluar dari semua perangkat, termasuk sesi yang diingat. Akun, kata sandi, passkey, dan autentikatornya tidak berubah.',
    cancel: 'Batal', close: 'Tutup', password: 'Kata sandimu saat ini', code: 'Kode autentikatormu',
    reason: 'Alasan (opsional)', pending: 'Mengakhiri sesi…', success: (count: string) => count === '0' ? 'Tidak ada sesi yang perlu diakhiri.' : 'Sesi diakhiri: ' + count,
    forbidden: 'Kamu tidak bisa mengakhiri sesi pengguna ini.', changed: 'Akses atau akun aktif berubah. Tutup dialog dan periksa lagi.',
    invalid: 'Periksa kata sandi, kode autentikator, dan alasan jika diisi.', unavailable: 'Pengakhiran sesi yang aman sedang tidak tersedia.',
    failed: 'Belum bisa dipastikan apakah sesi berakhir. Periksa sebelum mencoba lagi.',
  },
} as const;

function EndUserSessions({ id, name, email, accountId, locale, control, expireSession, close, restoreFocus, onEnded }: {
  id: number; name: string; email?: string; accountId: number; locale: Locale; control: SessionControl;
  expireSession: () => void; close: () => void; restoreFocus: () => void; onEnded: () => void;
}) {
  const t = copy[locale];
  const field = useId();
  const write = useRef<AbortController>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState(false);
  useEffect(() => () => write.current?.abort(), []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!control.can_end_all || write.current || stale) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    const code = String(fields.get('totp_code') ?? '');
    const reason = String(fields.get('reason') ?? '').trim();
    form.reset();
    const controller = new AbortController();
    write.current = controller;
    setPending(true);
    setError(undefined);
    void endUserSessions(id, accountId, {
      password, ...(control.requires_totp ? { totp_code: code } : {}), ...(reason ? { reason } : {}),
    }, controller.signal).then((ended) => {
      if (controller.signal.aborted) return;
      close();
      onEnded();
      toast.success(t.success(new Intl.NumberFormat(locale).format(ended)));
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      const status = failure instanceof ApiHttpError ? failure.status : undefined;
      if (status === 401) { expireSession(); return; }
      if (status === 403 || status === 404 || status === 409 || status === 419 || status === 503) setStale(true);
      setError(status === 403 || status === 404 ? t.forbidden : status === 409 || status === 419 ? t.changed
        : status === 422 ? t.invalid : status === 503 ? t.unavailable : t.failed);
    }).finally(() => {
      if (write.current === controller) write.current = null;
      if (!controller.signal.aborted) setPending(false);
    });
  }

  const target = email ? name + ' · ' + email : name;
  return <SecurityActionDialog {...{ locale, pending, close, restoreFocus, target }} title={t.action + '?'} size="proof">
        <SecurityActionImpact locale={locale} destructive>{t.prompt}</SecurityActionImpact>
        <form className="users-status-form" onSubmit={submit}>
          <label htmlFor={field + '-reason'}>{t.reason}</label>
          <textarea id={field + '-reason'} className="ui-input" name="reason" maxLength={500} rows={2} placeholder={locale === 'id' ? 'Tambahkan konteks tindakan' : 'Add context for this action'} disabled={pending || stale} />
          <p className="security-action-proof-hint">{t.identity}</p>
          <div className="security-action-fields" data-has-totp={control.requires_totp || undefined}>
            <div className="security-action-field">
              <label htmlFor={field + '-password'}>{t.password}</label>
              <PasswordInput locale={locale} id={field + '-password'} name="password" autoComplete="current-password" maxLength={72} disabled={pending || stale} required />
            </div>
            {control.requires_totp && <div className="security-action-field">
              <label htmlFor={field + '-code'}>{t.code}</label>
              <input className="ui-input" id={field + '-code'} name="totp_code" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
                pattern="[0-9]{6}" disabled={pending || stale} required />
            </div>}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="users-dialog-actions">
            <Button type="button" data-security-cancel variant="secondary" disabled={pending} onClick={close}>{t.cancel}</Button>
            <Button type="submit" className="users-destructive" disabled={pending || stale}>{pending ? t.pending : t.action}</Button>
          </div>
        </form>
  </SecurityActionDialog>;
}

export function UserSessionsSection({ id, name, email, accountId, locale, control, expireSession, onConfirmingChange, onEnded }: {
  id: number; name: string; email?: string; accountId: number; locale: Locale; control: SessionControl;
  expireSession: () => void; onConfirmingChange: (confirming: boolean) => void; onEnded: () => void;
}) {
  const t = copy[locale];
  const [open, setOpen] = useState(false);
  const eligible = control.can_end_all && control.active_sessions !== null && control.active_sessions > 0;
  const confirming = open && eligible;
  if (open && !eligible) setOpen(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!confirming) return;
    onConfirmingChange(true);
    return () => onConfirmingChange(false);
  }, [confirming, onConfirmingChange]);
  return <section aria-label={t.label} className="user-detail-sessions">
    <h3>{t.devices}</h3>
    <ul className="user-detail-methods"><li className="user-detail-method security-sessions">
      <span className="user-detail-method-label"><strong>{t.active}</strong><span className="security-method-state" aria-live="polite">{!control.can_end_all || control.active_sessions === null
        ? t.unavailableCount : control.active_sessions === 0 ? t.empty : t.count(new Intl.NumberFormat(locale).format(control.active_sessions), control.active_sessions === 1)}</span></span>
      {eligible && <SecurityRowAction ref={button} onClick={() => setOpen(true)}>{t.action}</SecurityRowAction>}
    </li></ul>
    {confirming && <EndUserSessions {...{ id, name, email, accountId, locale, control, expireSession, onEnded }} close={() => setOpen(false)}
      restoreFocus={() => button.current?.focus({ preventScroll: true })} />}
  </section>;
}

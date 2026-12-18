import { toast } from 'sonner';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SecurityActionDialog, SecurityActionForm } from './security-action-dialog';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { checkFactorApproval, completeFactorRecovery, requestFactorApproval, type FactorApproval, type RecoveryFactor } from '../api/user-security-recovery-api';

const copy = {
  en: { title: 'Sign-in recovery', passkeyTitle: 'Request passkey recovery?', totpTitle: 'Request authenticator recovery?', passkeys: 'Passkeys', totp: 'Authenticator (2FA)', ask: 'Request approval', check: 'Check approval', pending: 'Waiting for the account owner to approve.', approved: 'The owner approved this request. Confirm with your own credentials to finish.', passkeyImpact: 'The owner receives an approval request. Nothing is removed now. If approved and finalized, passkeys are removed and existing sessions end.', totpImpact: 'The owner receives an approval request. Nothing is removed now. If approved and finalized, the authenticator and backup codes are removed and existing sessions end.', changed: 'This approval is no longer available. To continue, confirm a new request.', failed: 'Could not complete the request. Check the details and try again.', completed: 'Sign-in factor removed. The user’s sessions have ended.', close: 'Close', password: 'Your current password', code: 'Your authenticator code', reason: 'Reason', detail: 'Reason details', options: ['Account recovery', 'Security', 'Other'], remove: 'Remove sign-in factor' },
  id: { title: 'Pemulihan akses masuk', passkeyTitle: 'Minta pemulihan passkey?', totpTitle: 'Minta pemulihan autentikator?', passkeys: 'Passkey', totp: 'Autentikator (2FA)', ask: 'Minta persetujuan', check: 'Periksa persetujuan', pending: 'Menunggu persetujuan pemilik akun.', approved: 'Pemilik akun sudah menyetujui. Konfirmasi dengan kredensialmu untuk menyelesaikan.', passkeyImpact: 'Pemilik akun menerima permintaan persetujuan. Belum ada metode yang dihapus. Jika disetujui dan diselesaikan, passkey dihapus dan sesi yang ada diakhiri.', totpImpact: 'Pemilik akun menerima permintaan persetujuan. Belum ada metode yang dihapus. Jika disetujui dan diselesaikan, autentikator dan kode cadangan dihapus, lalu sesi yang ada diakhiri.', changed: 'Persetujuan ini tidak tersedia lagi. Konfirmasi permintaan baru untuk melanjutkan.', failed: 'Permintaan belum bisa diproses. Periksa detail lalu coba lagi.', completed: 'Metode masuk dihapus. Sesi pengguna sudah diakhiri.', close: 'Tutup', password: 'Kata sandimu saat ini', code: 'Kode autentikatormu', reason: 'Alasan', detail: 'Rincian alasan', options: ['Pemulihan akun', 'Keamanan', 'Lainnya'], remove: 'Hapus metode masuk' },
} as const;
const reasons = ['account_recovery', 'security', 'other'] as const;

export function assistedFactorLabel(factor: RecoveryFactor, locale: Locale) {
  if (locale === 'id') return factor === 'passkeys' ? 'Pulihkan akses passkey' : 'Pulihkan akses 2FA';
  return factor === 'passkeys' ? 'Recover passkey sign-in' : 'Recover authenticator sign-in';
}

export function AssistedFactorDialog({ user, name, email, factor, accountId, locale, close, restoreFocus, expireSession, refresh }: {
  user: number; name: string; email?: string; factor: RecoveryFactor; accountId: number; locale: Locale; close: () => void;
  restoreFocus: () => void; expireSession: () => void; refresh: () => void;
}) {
  const t = copy[locale];
  const [approval, setApproval] = useState<FactorApproval>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [completed, setCompleted] = useState(false);
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setMessage(undefined);
    setPending(true);
    try { await action(controller.signal); } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      else if (status === 409 || status === 404) { setApproval(undefined); setMessage(t.changed); }
      else setMessage(t.failed);
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!approval?.approved || active.current) return;
    const input = new FormData(event.currentTarget);
    const reason = reasons.find((value) => value === input.get('reason'));
    const reason_detail = String(input.get('detail') ?? '').trim();
    if (!reason || !reason_detail) { setMessage(t.failed); return; }
    const password = String(input.get('password') ?? '');
    const totp_code = String(input.get('totp_code') ?? '');
    event.currentTarget.reset();
    void run(async (signal) => {
      await completeFactorRecovery(user, factor, { approval_id: approval.id, password, totp_code, reason, reason_detail }, accountId, signal);
      if (!signal.aborted) { toast.success(t.completed); setCompleted(true); refresh(); }
    });
  }

  const initial = !approval && !completed;
  const target = email ? name + ' · ' + email : name;

  async function request(reason?: string) {
    await run(async (signal) => {
      const result = await requestFactorApproval(user, factor, accountId, signal, reason);
      if (!signal.aborted) setApproval(result);
    });
  }

  return <SecurityActionDialog {...{ locale, pending, close, restoreFocus, target }}
    size={!completed && approval?.approved ? "proof" : "compact"} title={initial ? (factor === 'passkeys' ? t.passkeyTitle : t.totpTitle) : t.title}>
      {initial ? <SecurityActionForm {...{ locale, pending, close }} impact={factor === 'passkeys' ? t.passkeyImpact : t.totpImpact} label={t.ask} error={message}
        submit={(reason) => void request(reason)} /> : <>
        <p role="status">{completed ? t.completed : approval?.approved ? t.approved : t.pending}</p>
        {message && <p role="alert" className="security-action-error">{message}</p>}
        {!completed && !approval?.approved && <Button disabled={pending} onClick={() => {
          if (!approval) return;
          void run(async (signal) => {
            const result = await checkFactorApproval(user, factor, approval.id, accountId, signal);
            if (!signal.aborted) setApproval(result);
          });
        }}>{t.check}</Button>}
        {!completed && approval?.approved && <form className="users-status-form" onSubmit={submit}>
          <div className="security-action-fields" data-has-totp="true">
            <label className="security-action-field">{t.password}<input className="ui-input" name="password" type="password" autoComplete="current-password" maxLength={72} required /></label>
            <label className="security-action-field">{t.code}<input className="ui-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
          </div>
          <label className="security-action-field">{t.reason}<select className="ui-input" name="reason">{reasons.map((reason, index) => <option value={reason} key={reason}>{t.options[index]}</option>)}</select></label>
          <label className="security-action-field">{t.detail}<textarea className="ui-input" name="detail" maxLength={500} required /></label>
          <Button type="submit" disabled={pending}>{t.remove}</Button>
        </form>}
      </>}
  </SecurityActionDialog>;
}

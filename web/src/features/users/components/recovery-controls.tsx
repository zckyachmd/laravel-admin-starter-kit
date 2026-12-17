import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { KeyRoundIcon, MailIcon, ShieldCheckIcon } from 'lucide-react';
import type { DirectoryUser } from '../api/users-api';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/inline-confirmation';
import { ApiHttpError } from '@/lib/api/errors';
import { readUserSecurityRecovery, requestUserVerificationEmail } from '../api/user-security-recovery-api';
import type { Locale } from '@/locales';

const copy = {
  id: { email: 'Email', passkey: 'Passkey', totp: 'Autentikator (2FA)', verified: 'Terverifikasi', unverified: 'Belum terverifikasi', registered: 'Terdaftar', active: 'Aktif', inactive: 'Belum diatur', unavailable: 'Tidak diketahui', action: 'Kirim email verifikasi', prompt: 'Kirim tautan verifikasi ke alamat email akun saat ini?', cancel: 'Batal', send: 'Kirim', pending: 'Mengirim…', success: 'Permintaan email verifikasi diterima.', failed: 'Email verifikasi tidak dapat diminta.', limited: 'Tunggu sebentar sebelum mengirim lagi.' },
  en: { email: 'Email', passkey: 'Passkey', totp: 'Authenticator (2FA)', verified: 'Verified', unverified: 'Not verified', registered: 'Registered', active: 'Active', inactive: 'Not set up', unavailable: 'Unknown', action: 'Send verification email', prompt: 'Send a verification link to this account’s current email address?', cancel: 'Cancel', send: 'Send', pending: 'Sending…', success: 'Verification email request accepted.', failed: 'Could not request the verification email.', limited: 'Wait before requesting another email.' },
};

export function RecoveryControls({ id, accountId, locale, expireSession, security }: { id: number; accountId: number; locale: Locale; expireSession: () => void; security?: DirectoryUser['security'] }) {
  const t = copy[locale];
  const [query, setQuery] = useSearchParams();
  const [allowed, setAllowed] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const write = useRef<AbortController>(null);
  const requested = query.get('action') === 'verification';
  const actionButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    void readUserSecurityRecovery(id, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setAllowed(data.can_resend_verification);
      }).catch(() => {});
    return () => { abort.abort(); write.current?.abort(); };
  }, [id]);

  const canSend = allowed && security?.email_verified === false;
  const open = canSend && (requested || confirm);
  useLayoutEffect(() => {
    if (open) cancelButton.current?.focus();
    else if (wasOpen.current) actionButton.current?.focus();
    wasOpen.current = open;
  }, [open]);
  function close() {
    setConfirm(false);
    if (requested) setQuery((params) => { const next = new URLSearchParams(params); next.delete('action'); return next; }, { replace: true });
  }

  async function send() {
    if (!open || write.current) return;
    const abort = new AbortController();
    write.current = abort;
    setPending(true);
    try {
      await requestUserVerificationEmail(id, accountId, abort.signal);
      if (!abort.signal.aborted) { close(); toast.success(t.success); }
    } catch (error) {
      if (abort.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      else toast.error(status === 429 ? t.limited : t.failed);
    }
    finally {
      if (write.current === abort) write.current = null;
      if (!abort.signal.aborted) setPending(false);
    }
  }

  const methods = [
    { name: t.email, Icon: MailIcon, enabled: security?.email_verified, positive: t.verified, negative: t.unverified },
    { name: t.passkey, Icon: KeyRoundIcon, enabled: security?.passkey_configured, positive: t.registered, negative: t.inactive },
    { name: t.totp, Icon: ShieldCheckIcon, enabled: security?.totp_configured, positive: t.active, negative: t.inactive },
  ];
  return <ul className="user-detail-methods">
    {methods.map(({ name, Icon, enabled, positive, negative }, index) => <li key={name} className="user-detail-method">
      <span className="user-detail-method-icon"><Icon size={17} aria-hidden="true" /></span>
      <div className="user-detail-method-label"><strong>{name}</strong>
        <span className="users-status" data-status={enabled === true ? 'active' : undefined}>{enabled == null ? t.unavailable : enabled ? positive : negative}</span>
      </div>
      {index === 0 && canSend && !open && <Button ref={actionButton} className="user-detail-method-action" variant="secondary" onClick={() => setConfirm(true)}>{t.action}</Button>}
      {index === 0 && open && <div className="user-detail-method-confirm">
        <InlineConfirmation prompt={t.prompt}>
          <div className="user-detail-confirm-actions">
            <Button ref={cancelButton} variant="secondary" disabled={pending} onClick={close}>{t.cancel}</Button>
            <Button disabled={pending} onClick={() => void send()}>{pending ? t.pending : t.send}</Button>
          </div>
        </InlineConfirmation>
      </div>}
    </li>)}
  </ul>;
}

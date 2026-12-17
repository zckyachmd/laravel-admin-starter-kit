import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/inline-confirmation';
import { ApiHttpError } from '@/lib/api/errors';
import { readUserSecurityRecovery, requestUserVerificationEmail } from '../api/user-security-recovery-api';
import type { Locale } from '@/locales';

const copy = {
  id: { action: 'Kirim email verifikasi', prompt: 'Kirim tautan verifikasi ke alamat email akun saat ini?', cancel: 'Batal', send: 'Kirim', pending: 'Mengirim…', success: 'Permintaan email verifikasi diterima.', failed: 'Email verifikasi tidak dapat diminta.', limited: 'Tunggu sebentar sebelum mengirim lagi.' },
  en: { action: 'Send verification email', prompt: 'Send a verification link to this account’s current email address?', cancel: 'Cancel', send: 'Send', pending: 'Sending…', success: 'Verification email request accepted.', failed: 'Could not request the verification email.', limited: 'Wait before requesting another email.' },
};

export function RecoveryControls({ id, accountId, locale, expireSession }: { id: number; accountId: number; locale: Locale; expireSession: () => void }) {
  const t = copy[locale];
  const [query, setQuery] = useSearchParams();
  const [allowed, setAllowed] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const write = useRef<AbortController>(null);
  const requested = query.get('action') === 'verification';
  const actionButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void readUserSecurityRecovery(id, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setAllowed(data.can_resend_verification);
      }).catch(() => {});
    return () => { abort.abort(); write.current?.abort(); };
  }, [id]);

  const open = allowed && (requested || confirm);
  useEffect(() => { if (open) cancelButton.current?.focus(); }, [open]);
  function close() {
    setConfirm(false);
    if (requested) setQuery((params) => { const next = new URLSearchParams(params); next.delete('action'); return next; }, { replace: true });
    requestAnimationFrame(() => actionButton.current?.focus());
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

  return allowed ? <div>
    <Button ref={actionButton} variant="secondary" onClick={() => setConfirm(true)}>{t.action}</Button>
    {open && <InlineConfirmation prompt={t.prompt}>
      <div className="mt-2 flex gap-2">
        <Button ref={cancelButton} variant="secondary" disabled={pending} onClick={close}>{t.cancel}</Button>
        <Button disabled={pending} onClick={() => void send()}>{pending ? t.pending : t.send}</Button>
      </div>
    </InlineConfirmation>}
  </div> : null;
}

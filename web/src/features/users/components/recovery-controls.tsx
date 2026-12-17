import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KeyRoundIcon, MailIcon, ShieldCheckIcon } from 'lucide-react';
import type { DirectoryUser } from '../api/users-api';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/inline-confirmation';
import { ApiHttpError } from '@/lib/api/errors';
import { readUserSecurityRecovery, requestUserVerificationEmail, type RecoveryFactor } from '../api/user-security-recovery-api';
import type { Locale } from '@/locales';
import type { SessionControl } from '../api/user-session-control-api';
import { AssistedFactorDialog, assistedFactorLabel } from './assisted-factor-dialog';
import { EndUserSessionsRow } from './end-user-sessions';

const copy = {
  id: { email: 'Email', passkey: 'Passkey', totp: 'Autentikator (2FA)', verified: 'Terverifikasi', unverified: 'Belum terverifikasi', registered: 'Terdaftar', active: 'Aktif', inactive: 'Belum diatur', unavailable: 'Tidak diketahui', action: 'Kirim email verifikasi', prompt: 'Kirim tautan verifikasi ke alamat email akun saat ini?', cancel: 'Batal', send: 'Kirim', pending: 'Mengirim…', success: 'Permintaan email verifikasi diterima.', failed: 'Email verifikasi tidak dapat diminta.', limited: 'Tunggu sebentar sebelum mengirim lagi.' },
  en: { email: 'Email', passkey: 'Passkey', totp: 'Authenticator (2FA)', verified: 'Verified', unverified: 'Not verified', registered: 'Registered', active: 'Active', inactive: 'Not set up', unavailable: 'Unknown', action: 'Send verification email', prompt: 'Send a verification link to this account’s current email address?', cancel: 'Cancel', send: 'Send', pending: 'Sending…', success: 'Verification email request accepted.', failed: 'Could not request the verification email.', limited: 'Wait before requesting another email.' },
};

export function RecoveryControls({ id, accountId, locale, expireSession, security, name, passkeyCount, sessionControl, refresh, onConfirmingChange }: { id: number; accountId: number; locale: Locale; expireSession: () => void; security?: DirectoryUser['security']; name: string; passkeyCount?: number; sessionControl?: SessionControl; refresh: () => void; onConfirmingChange: (confirming: boolean) => void }) {
  const t = copy[locale];
  const [capabilities, setCapabilities] = useState<Awaited<ReturnType<typeof readUserSecurityRecovery>>>();
  const [factor, setFactor] = useState<RecoveryFactor>();
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const factorTrigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [endingSessions, setEndingSessions] = useState(false);
  const actionButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void readUserSecurityRecovery(id, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setCapabilities(data);
      }).catch(() => {});
    return () => abort.abort();
  }, [id, recoveryRevision]);

  const canSend = capabilities?.can_resend_verification === true && security?.email_verified === false;
  const confirming = canSend && open;
  useLayoutEffect(() => {
    onConfirmingChange(confirming || endingSessions || factor !== undefined);
    return () => { if (confirming || endingSessions || factor !== undefined) onConfirmingChange(false); };
  }, [confirming, endingSessions, factor, onConfirmingChange]);
  const canRecover = (method: RecoveryFactor) => (method === 'passkeys'
    ? capabilities?.can_disable_passkeys === true : capabilities?.can_disable_totp === true);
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
        {index === 1 && passkeyCount !== undefined && <span className="ui-muted">{new Intl.NumberFormat(locale).format(passkeyCount)} {locale === 'id' || passkeyCount === 1 ? 'passkey' : 'passkeys'}</span>}
      </div>
      {index !== 0 && canRecover(index === 1 ? 'passkeys' : 'totp') && <Button type="button"
        variant="secondary" className="user-detail-method-action"
        onClick={(event) => { factorTrigger.current = event.currentTarget; setFactor(index === 1 ? 'passkeys' : 'totp'); }}>
        {assistedFactorLabel(index === 1 ? 'passkeys' : 'totp', locale)}
      </Button>}
      {index === 0 && canSend && !open && <Button ref={actionButton} className="user-detail-method-action" variant="secondary" onClick={() => setOpen(true)}>{t.action}</Button>}
      {index === 0 && canSend && open && <div className="user-detail-method-confirm">
        <UserVerificationConfirm {...{ id, accountId, locale, expireSession }} close={() => {
          setOpen(false);
          requestAnimationFrame(() => actionButton.current?.focus({ preventScroll: true }));
        }} />
      </div>}
    </li>)}
    {factor && <AssistedFactorDialog user={id} factor={factor} {...{ name, accountId, locale, expireSession }}
      close={() => setFactor(undefined)} restoreFocus={() => factorTrigger.current?.focus({ preventScroll: true })}
      refresh={() => { setCapabilities(undefined); setRecoveryRevision((value) => value + 1); refresh(); }} />}
    {sessionControl && <EndUserSessionsRow {...{ id, name, accountId, locale, expireSession }} control={sessionControl} onConfirmingChange={setEndingSessions} />}
  </ul>;
}

export function UserVerificationConfirm({ id, accountId, locale, expireSession, close, dialog }: {
  id: number; accountId: number; locale: Locale; expireSession: () => void; close: () => void;
  dialog?: { email: string; restoreFocus: () => void };
}) {
  const t = copy[locale];
  const [pending, setPending] = useState(false);
  const write = useRef<AbortController>(null);
  useEffect(() => () => write.current?.abort(), []);
  const cancelButton = useRef<HTMLButtonElement>(null);

  async function send() {
    if (write.current) return;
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

  const confirmation = <InlineConfirmation prompt={t.prompt}>
    <div className="user-detail-confirm-actions">
      <Button ref={cancelButton} autoFocus={!dialog} variant="secondary" disabled={pending} onClick={close}>{t.cancel}</Button>
      <Button disabled={pending} onClick={() => void send()}>{pending ? t.pending : t.send}</Button>
    </div>
  </InlineConfirmation>;

  if (!dialog) return confirmation;
  return <Dialog open onOpenChange={(open) => { if (!open && !write.current) close(); }}>
    <DialogContent className="users-dialog" placement="responsive"
      onPointerDownOutside={(event) => event.preventDefault()}
      onOpenAutoFocus={(event) => { event.preventDefault(); cancelButton.current?.focus(); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); dialog.restoreFocus(); }}>
      <DialogHeader title={t.action} closeLabel={locale === 'id' ? 'Tutup' : 'Close'} />
      <div className="users-dialog-body">
        <DialogDescription className="break-all font-medium">{dialog.email}</DialogDescription>
        {confirmation}
      </div>
    </DialogContent>
  </Dialog>;
}

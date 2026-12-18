import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DirectoryUser } from '../api/users-api';
import { toast } from 'sonner';
import { ApiHttpError } from '@/lib/api/errors';
import { readUserSecurityRecovery, requestUserVerificationEmail, type RecoveryFactor } from '../api/user-security-recovery-api';
import type { Locale } from '@/locales';
import { directoryUi } from '@/locales/users';
import { Badge } from '@/components/ui/badge';
import { SecurityActionDialog, SecurityActionForm, SecurityRowAction } from './security-action-dialog';
import { AssistedFactorDialog, assistedFactorLabel } from './assisted-factor-dialog';

const copy = {
  id: { heading: 'Metode masuk', checkingActions: 'Memeriksa aksi keamanan yang tersedia…', recoveryUnavailable: 'Pemulihan metode masuk tidak tersedia untuk akun ini.', approval: 'Persetujuan pemilik akun diperlukan sebelum metode masuk dapat dihapus.', email: 'Verifikasi email', passkey: 'Passkey', totp: 'Autentikator (2FA)', verified: 'Terverifikasi', unverified: 'Belum terverifikasi', registered: 'Terdaftar', active: 'Aktif', noPasskeys: 'Belum diatur', inactive: 'Belum aktif', unavailable: 'Tidak diketahui', recoverTotp: 'Pulihkan 2FA', recoverPasskey: 'Pulihkan passkey', title: 'Kirim email verifikasi?', prompt: 'Tautan verifikasi dikirim ke alamat email saat ini. Akun tidak langsung terverifikasi.', pending: 'Mengirim…', success: 'Permintaan email verifikasi diterima.', failed: 'Email verifikasi tidak dapat diminta.', limited: 'Tunggu sebentar sebelum mengirim lagi.' },
  en: { heading: 'Sign-in methods', checkingActions: 'Checking available security actions…', recoveryUnavailable: 'Sign-in recovery is unavailable for this account.', approval: 'Account owner approval is required before a sign-in factor can be removed.', email: 'Email verification', passkey: 'Passkeys', totp: 'Authenticator (2FA)', verified: 'Verified', unverified: 'Not verified', registered: 'Registered', active: 'Enabled', noPasskeys: 'None registered', inactive: 'Not enabled', unavailable: 'Unknown', recoverTotp: 'Recover 2FA', recoverPasskey: 'Recover passkey', title: 'Send verification email?', prompt: 'A verification link goes to the current email address. This does not verify the account automatically.', pending: 'Sending…', success: 'Verification email request accepted.', failed: 'Could not request the verification email.', limited: 'Wait before requesting another email.' },
};

export const signInMethodsLabel = { id: copy.id.heading, en: copy.en.heading } as const;

export function RecoveryControls({ id, accountId, locale, expireSession, security, canOpenSecurity, name, email, passkeyCount, refresh, onConfirmingChange, sessionRow }: { id: string; accountId: string; locale: Locale; expireSession: () => void; security?: DirectoryUser['security']; canOpenSecurity?: boolean; name: string; email?: string; passkeyCount?: number; refresh: () => void; onConfirmingChange: (confirming: boolean) => void; sessionRow?: ReactNode }) {
  const t = copy[locale];
  const [capabilities, setCapabilities] = useState<Awaited<ReturnType<typeof readUserSecurityRecovery>> | null>();
  const [factor, setFactor] = useState<RecoveryFactor>();
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const factorTrigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const actionButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void readUserSecurityRecovery(id, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setCapabilities(data);
      }).catch(() => { if (!abort.signal.aborted) setCapabilities(null); });
    return () => abort.abort();
  }, [id, recoveryRevision]);

  // Redacted metadata must not hide a granted action; known contradictory data should still fail closed.
  const canSend = capabilities?.can_resend_verification === true && security?.email_verified !== true;
  const confirming = canSend && open;
  useLayoutEffect(() => {
    onConfirmingChange(confirming || factor !== undefined);
    return () => { if (confirming || factor !== undefined) onConfirmingChange(false); };
  }, [confirming, factor, onConfirmingChange]);
  const canRecover = (method: RecoveryFactor) => method === 'passkeys'
    ? capabilities?.can_disable_passkeys === true && security?.passkey_configured !== false
    : capabilities?.can_disable_totp === true && security?.totp_configured !== false;
  const registered = passkeyCount == null ? t.registered : new Intl.NumberFormat(locale).format(passkeyCount) + ' ' + t.registered.toLocaleLowerCase(locale);
  const methods = [
    { name: t.email, enabled: security?.email_verified, positive: t.verified, negative: t.unverified },
    { name: t.passkey, enabled: security?.passkey_configured, positive: registered, negative: t.noPasskeys },
    { name: t.totp, enabled: security?.totp_configured, positive: t.active, negative: t.inactive },
  ];
  const checkingActions = capabilities === undefined && (canOpenSecurity || security?.email_verified === false
    || security?.passkey_configured === true || security?.totp_configured === true);
  const requiresApproval = canRecover('passkeys') || canRecover('totp');
  const recoveryUnavailable = !requiresApproval && (
    (security?.passkey_configured === true && capabilities?.can_disable_passkeys === false) ||
    (security?.totp_configured === true && capabilities?.can_disable_totp === false)
  );
  return <>
    <div className="user-detail-section-heading">
      <h3>{t.heading}</h3>
      {checkingActions && <p role="status">{t.checkingActions}</p>}
      {requiresApproval && <p>{t.approval}</p>}
      {recoveryUnavailable && <p>{t.recoveryUnavailable}</p>}
    </div>
    <ul className="user-detail-methods" aria-busy={checkingActions || undefined}>
    {methods.map(({ name, enabled, positive, negative }, index) => {
      const method = index === 1 ? 'passkeys' : 'totp';
      const hasAction = index === 0 ? canSend : canRecover(method);
      const status = enabled == null ? t.unavailable : enabled ? positive : negative;
      return <li key={name} className="user-detail-method security-method" data-has-action={hasAction || undefined}>
        <strong>{name}</strong>
        {index === 0 && enabled === true
          ? <Badge className="security-method-state" variant="outline">{status}</Badge>
          : <span className="security-method-state">{status}</span>}
        {index !== 0 && hasAction && <SecurityRowAction
          aria-label={method === 'totp' ? t.recoverTotp : locale === 'id' ? t.recoverPasskey : assistedFactorLabel(method, locale)}
          onClick={(event) => { factorTrigger.current = event.currentTarget; setFactor(method); }}>
          {method === 'passkeys' ? t.recoverPasskey : t.recoverTotp}
        </SecurityRowAction>}
        {index === 0 && hasAction && <SecurityRowAction ref={actionButton}
          onClick={() => setOpen(true)}>{directoryUi[locale].requestVerification}</SecurityRowAction>}
      </li>;
    })}
    {sessionRow}
    </ul>
    {confirming && <UserVerificationConfirm {...{ id, accountId, locale, expireSession }} close={() => setOpen(false)}
      dialog={{ target: email ? name + ' · ' + email : name, restoreFocus: () => actionButton.current?.focus({ preventScroll: true }) }} />}
    {factor && <AssistedFactorDialog user={id} factor={factor} {...{ name, email, accountId, locale, expireSession }}
      close={() => setFactor(undefined)} restoreFocus={() => factorTrigger.current?.focus({ preventScroll: true })}
      refresh={() => { setCapabilities(undefined); setRecoveryRevision((value) => value + 1); refresh(); }} />}
  </>;
}

function UserVerificationConfirm({ id, accountId, locale, expireSession, close, dialog }: {
  id: string; accountId: string; locale: Locale; expireSession: () => void; close: () => void;
  dialog: { target: string; restoreFocus: () => void };
}) {
  const t = copy[locale];
  const [pending, setPending] = useState(false);
  const write = useRef<AbortController>(null);
  useEffect(() => () => write.current?.abort(), []);
  const [error, setError] = useState<string>();

  async function send(reason?: string) {
    if (write.current) return;
    const abort = new AbortController();
    write.current = abort;
    setPending(true);
    setError(undefined);
    try {
      await requestUserVerificationEmail(id, accountId, abort.signal, reason);
      if (!abort.signal.aborted) { close(); toast.success(t.success); }
    } catch (error) {
      if (abort.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      else setError(status === 429 ? t.limited : t.failed);
    }
    finally {
      if (write.current === abort) write.current = null;
      if (!abort.signal.aborted) setPending(false);
    }
  }

  return <SecurityActionDialog {...{ locale, pending, close }} title={t.title}
    target={dialog.target} restoreFocus={dialog.restoreFocus}>
    <SecurityActionForm {...{ locale, pending, error, close }} impact={t.prompt} label={pending ? t.pending : directoryUi[locale].requestVerification}
      submit={(reason) => void send(reason)} />
  </SecurityActionDialog>;
}

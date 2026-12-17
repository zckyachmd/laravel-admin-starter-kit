import { authCapabilities } from '@/lib/api/auth-capabilities';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { CheckIcon, CopyIcon, ExternalLinkIcon, ShieldCheckIcon, SmartphoneIcon } from 'lucide-react';
import { totpEnrollmentCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { authError } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { cancelTotpEnrollment, confirmTotpEnrollment, startTotpEnrollment, verifyTotpEnrollment } from '../api/totp-enrollment-api';
import { BackupCodeActions, downloadTotpFile, TotpAlert, TotpCodeInput, TotpDialog } from './totp-shared';
import type { BackupCodeAccount } from './totp-backup-file';
import { createTotpQr } from './totp-local-qr';
import { totpCopy } from './totp-copy';

type Setup = { step: 'password' | 'expired' }
  | { step: 'verify'; id: string; secret: string }
  | { step: 'backup'; id: string; codes: string[]; issuedAt: Date; saved: boolean };
const initial: Setup = { step: 'password' };
const apps = [
  { name: 'Google Authenticator', href: 'https://support.google.com/accounts/answer/1066447' },
  { name: 'Microsoft Authenticator', href: 'https://www.microsoft.com/security/authenticator/mobile-app' },
];

function PrepareAuthenticator({ disabled, invalid, locale }: { disabled: boolean; invalid: boolean; locale: Locale }) {
  const copy = totpCopy[locale];
  const id = useId();
  return <>
    <section className="totp-apps" aria-label={copy.apps}>
      <strong>{copy.apps}</strong>
      <p className="ui-muted">{copy.appsHelp}</p>
      <ul>{apps.map((app) => <li key={app.name}>
        <SmartphoneIcon aria-hidden="true" />
        <div><strong>{app.name}</strong><small>{copy.appPlatform}</small></div>
        <a href={app.href} target="_blank" rel="noopener noreferrer" aria-label={copy.openApp + ': ' + app.name}>
          {copy.openApp}<ExternalLinkIcon aria-hidden="true" />
        </a>
      </li>)}</ul>
    </section>
    <Field>
      <FieldLabel htmlFor={id}>{copy.password}</FieldLabel>
      <PasswordInput id={id} name="password" locale={locale} autoComplete="current-password" required disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={invalid ? id + '-error' : undefined} />
      {invalid && <FieldError id={id + '-error'}>{copy.invalidPassword}</FieldError>}
    </Field>
  </>;
}

function ProvisionAuthenticator({ secret, label, zoom, setZoom, disabled, locale }: {
  secret: string; label?: string; zoom: boolean; setZoom: (open: boolean) => void; disabled: boolean; locale: Locale;
}) {
  const copy = totpCopy[locale];
  const [manual, setManual] = useState(false);
  const [feedback, setFeedback] = useState<'success' | 'error' | 'downloadError'>();
  const [copying, setCopying] = useState(false);
  const issuer = authCapabilities().app_name.replaceAll(':', ' · ');
  const qr = useMemo(() => {
    try {
      return createTotpQr(secret, issuer, label || issuer);
    } catch {
      return undefined;
    }
  }, [secret, label, issuer]);
  const showManual = manual || !qr;

  async function copyKey() {
    setCopying(true);
    setFeedback(undefined);
    try {
      await navigator.clipboard.writeText(secret);
      setFeedback('success');
    } catch {
      setFeedback('error');
    } finally {
      setCopying(false);
    }
  }

  function download() {
    if (!qr) return;
    try { downloadTotpFile(qr, 'authenticator-setup.png'); }
    catch { setFeedback('downloadError'); }
  }

  if (zoom && qr) return <div className="totp-qr-frame totp-qr-zoom"><img src={qr} alt={copy.qrAlt} /></div>;
  return <>
    {showManual ? <div className="totp-manual">
      <strong>{copy.key}</strong>
      <p className="ui-muted">{copy.manualHelp}</p>
      <div className="totp-key-field">
        <code>{secret}</code>
        <Button variant="secondary" disabled={disabled || copying} onClick={() => void copyKey()}>
          {feedback === 'success' ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          {feedback === 'success' ? copy.copied : copy.copyKey}
        </Button>
      </div>
    </div> : <div className="totp-qr-frame"><img src={qr} alt={copy.qrAlt} /></div>}
    {qr && <div className="totp-inline-actions totp-qr-actions">
      {!showManual && <>
        <Button variant="secondary" disabled={disabled} onClick={() => setZoom(true)}>{copy.zoom}</Button>
        <Button variant="secondary" disabled={disabled} onClick={download}>{copy.downloadQr}</Button>
      </>}
      <Button variant="secondary" disabled={disabled} onClick={() => { setManual(!showManual); setFeedback(undefined); }}>
        {showManual ? copy.showQr : copy.manual}
      </Button>
    </div>}
    {feedback === 'error' || feedback === 'downloadError' || !qr
      ? <TotpAlert title={copy.error}>{feedback === 'error' ? copy.copyError : feedback === 'downloadError' ? copy.downloadError : copy.qrError}</TotpAlert>
      : <span className="sr-only" role="status">{feedback === 'success' ? copy.copied : ''}</span>}
  </>;
}

export function TotpEnrollmentPanel({ status, locale, controlsDisabled, running, run, onEnrolled, expireSession, account, enrolledActions }: {
  status: 'available' | 'enrolled' | 'unavailable'; locale: Locale; controlsDisabled: boolean; running: boolean;
  run: (action: () => Promise<void>) => Promise<void>; onEnrolled: () => void; expireSession: () => void; account: BackupCodeAccount; enrolledActions?: ReactNode;
}) {
  const t = totpEnrollmentCopy[locale];
  const copy = totpCopy[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<Setup>(initial);
  const [error, setError] = useState<string>();
  const [code, setCode] = useState('');
  const [zoom, setZoom] = useState(false);
  const request = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const disabled = running || controlsDisabled;

  useEffect(() => {
    const hide = () => {
      request.current?.abort();
      setOpen(false);
      setSetup(initial);
      setCode('');
      setZoom(false);
      setError(undefined);
    };
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      request.current?.abort();
    };
  }, []);

  const step = setup.step;
  useEffect(() => {
    if (open && (step !== 'password' || zoom)) formRef.current?.focus();
  }, [open, step, zoom]);

  function close(next: boolean) {
    if (next) { setOpen(true); return; }
    if (request.current || running) return;
    const enrollment = 'id' in setup ? setup.id : undefined;
    setOpen(false);
    setSetup(initial);
    setCode('');
    setZoom(false);
    setError(undefined);
    if (enrollment) void cancelTotpEnrollment(enrollment).catch(() => { /* The server expires abandoned drafts. */ });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || disabled || zoom) return;
    if (setup.step === 'expired') { setSetup(initial); return; }
    if (setup.step === 'backup' && !setup.saved) return;
    if (setup.step === 'verify' && !/^\d{6}$/.test(code)) return;
    const form = event.currentTarget;
    const password = setup.step === 'password' ? String(new FormData(form).get('password') ?? '') : '';
    if (setup.step === 'password') form.reset();
    setError(undefined);

    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      try {
        if (setup.step === 'password') {
          const result = await startTotpEnrollment(password, controller.signal);
          if (!controller.signal.aborted) setSetup({ step: 'verify', id: result.enrollment_id, secret: result.secret });
        } else if (setup.step === 'verify') {
          const codes = await verifyTotpEnrollment(setup.id, code, controller.signal);
          if (!controller.signal.aborted) {
            setCode('');
            setSetup({ step: 'backup', id: setup.id, codes, issuedAt: new Date(), saved: false });
          }
        } else if (setup.step === 'backup') {
          await confirmTotpEnrollment(setup.id, controller.signal);
          if (!controller.signal.aborted) {
            setSetup(initial);
            setOpen(false);
            onEnrolled();
          }
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        const status = failure instanceof ApiHttpError ? failure.status : undefined;
        if (status === 401 || status === 403 || status === 404) {
          setSetup(initial);
          setCode('');
          if (status === 401) { setOpen(false); expireSession(); return; }
        }
        if (status === 409) {
          setSetup({ step: 'expired' });
          setCode('');
        } else {
          const reason = authError(failure, 'checkFailed');
          setError(status === 422 && setup.step !== 'backup' ? (setup.step === 'password' ? copy.invalidPassword : copy.invalidCode)
            : reason === 'checkFailed' || reason === 'invalid' ? copy.failed : authCopy[locale][reason]);
        }
      } finally {
        if (request.current === controller) request.current = null;
      }
    });
  }

  const index = step === 'password' ? 0 : step === 'verify' || step === 'expired' ? 1 : 2;
  const title = zoom ? copy.zoom : step === 'password' ? copy.setup : step === 'verify' ? copy.connect : step === 'backup' ? copy.backupTitle : copy.expired;
  const description = zoom ? copy.scanHelp : step === 'password' ? copy.setupHelp : step === 'verify' ? copy.connectHelp
    : step === 'backup' ? copy.backupHelp : copy.expiredHelp;
  return <section className="account-row account-authenticator-row" aria-labelledby={id}>
    <span className="account-row-icon"><ShieldCheckIcon aria-hidden="true" /></span>
    <div className="account-row-copy">
      <div className="account-method-heading">
        <h3 id={id} className="font-semibold">{t.title}</h3>
        {status === 'enrolled' && <span className="account-method-status"><CheckIcon size={12} aria-hidden="true" />{copy.active}</span>}
      </div>
      <small>{status === 'enrolled' ? t.enabled : status === 'available' ? t.description : t.unavailable}</small>
    </div>
    {status === 'enrolled' && enrolledActions}
    {status === 'available' && <TotpDialog primary open={open} setOpen={close} trigger={copy.setup} actionLabel={copy.setupAction} disabled={disabled}
      title={title} description={description} locale={locale} busy={running}>
      <form method="post" ref={formRef} tabIndex={-1} onSubmit={submit} aria-busy={running}>
        <div className="totp-dialog-body" data-dialog-scroll-body="">
          {!zoom && <ol className={step === 'backup' ? 'sr-only' : 'totp-steps'}>{copy.steps.map((label, n) => <li key={label} aria-current={n === index ? 'step' : undefined}>{n + 1}. {label}</li>)}</ol>}
          {setup.step === 'password' && <PrepareAuthenticator locale={locale} disabled={disabled} invalid={error === copy.invalidPassword} />}
          {setup.step === 'verify' && <>
            <ProvisionAuthenticator secret={setup.secret} label={account.email} zoom={zoom} setZoom={setZoom} disabled={disabled} locale={locale} />
            {!zoom && <TotpCodeInput value={code} onChange={(value) => { setCode(value); setError(undefined); }}
              disabled={disabled} invalid={error === copy.invalidCode} locale={locale} />}
          </>}
          {setup.step === 'backup' && <BackupCodeActions codes={setup.codes} issuedAt={setup.issuedAt} account={account} locale={locale} disabled={disabled}
            onSaved={() => setSetup((current) => current.step === 'backup' && current.id === setup.id ? { ...current, saved: true } : current)} />}
          {setup.step === 'expired' && <TotpAlert title={copy.expired}>{copy.expiredHelp}</TotpAlert>}
          {error && !(setup.step === 'password' && error === copy.invalidPassword) && !zoom && <TotpAlert title={setup.step === 'backup' ? copy.activationFailed : copy.error}>
            {setup.step === 'backup' && error === copy.failed ? copy.activationHelp : error}
          </TotpAlert>}
        </div>
        <footer className="totp-dialog-actions">
          {zoom ? <Button onClick={() => setZoom(false)}>{copy.back}</Button> : <>
            <Button variant="secondary" disabled={disabled} onClick={() => close(false)}>{copy.cancel}</Button>
            <Button type="submit" disabled={disabled || (setup.step === 'backup' && !setup.saved)
              || (setup.step === 'verify' && code.length !== 6)}>
              {setup.step === 'password' ? copy.next : setup.step === 'verify' ? copy.verify : setup.step === 'backup' ? copy.activate : copy.retry}
            </Button>
          </>}
        </footer>
      </form>
    </TotpDialog>}
  </section>;
}

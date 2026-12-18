import { useId, useState, type ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { AlertCircleIcon, CheckIcon, CopyIcon, DownloadIcon, ShieldCheckIcon } from 'lucide-react';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { createBackupCodeFile, type BackupCodeAccount } from './totp-backup-file';
import { totpCopy } from './totp-copy';
import './totp-dialog.css';

export function TotpAlert({ title, children, success = false, warning = false }: { title: string; children: ReactNode; success?: boolean; warning?: boolean }) {
  const Icon = success ? ShieldCheckIcon : AlertCircleIcon;
  return <Alert variant={success ? 'success' : warning ? 'warning' : 'destructive'}>
    <Icon aria-hidden="true" />
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription>{children}</AlertDescription>
  </Alert>;
}

export function TotpDialog({ open, setOpen, trigger, actionLabel, disabled, title, description, children, locale, busy, primary = false, proof = false }: {
  open: boolean; setOpen: (open: boolean) => void; trigger?: string; actionLabel?: string; disabled: boolean; title: string;
  description: string; children: ReactNode; locale: Locale; busy: boolean; primary?: boolean; proof?: boolean;
}) {
  return <Dialog open={open} onOpenChange={setOpen}>
    {trigger && <DialogTrigger asChild><Button variant={primary ? "default" : "secondary"} disabled={disabled} aria-label={actionLabel ? trigger : undefined}>{actionLabel ?? trigger}</Button></DialogTrigger>}
    <DialogContent placement="responsive" className="totp-dialog" data-totp-proof={proof || undefined} onOpenAutoFocus={(event) => {
        const content = event.target;
        const password = content instanceof HTMLElement ? content.querySelector<HTMLInputElement>('input[name="password"]') : null;
        if (password) { event.preventDefault(); password.focus(); }
      }} onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
      onInteractOutside={(event) => event.preventDefault()}>
      <DialogHeader title={title} closeLabel={totpCopy[locale].close} />
      <DialogDescription className="totp-dialog-description">{description}</DialogDescription>
      {children}
    </DialogContent>
  </Dialog>;
}

export function TotpCodeInput({ value, onChange, disabled, invalid, locale }: {
  value: string; onChange: (value: string) => void; disabled: boolean; invalid: boolean; locale: Locale;
}) {
  const copy = totpCopy[locale];
  const id = useId();
  return <Field>
    <FieldLabel htmlFor={id}>{copy.code}</FieldLabel>
    <div className="totp-otp">
      <input id={id} name="code" className="ui-otp-entry" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        aria-describedby={id + '-help'} aria-invalid={invalid || undefined} value={value} disabled={disabled} required
        onChange={(event) => onChange(event.currentTarget.value.replace(/[^0-9]/g, '').slice(0, 6))} />
      <div className="totp-otp-slots" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => <span key={index} data-current={index === Math.min(5, value.length)}>{value[index]}</span>)}
      </div>
    </div>
    <p id={id + '-help'} className="ui-muted">{copy.codeHelp}</p>
  </Field>;
}

export function downloadTotpFile(url: string, name: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  try { anchor.click(); } finally { anchor.remove(); }
}

export function BackupCodeActions({ codes, account, issuedAt, locale, disabled, onSaved }: {
  codes: string[]; account: BackupCodeAccount; issuedAt: Date; locale: Locale; disabled: boolean; onSaved?: () => void;
}) {
  const copy = totpCopy[locale];
  const timeZone = useDisplayTimeZone();
  const [notice, setNotice] = useState<'copied' | 'downloaded' | 'copyError' | 'downloadError'>();
  const [copying, setCopying] = useState(false);
  const visibleNote = notice === 'downloaded' ? copy.downloadedCodes : '';

  async function copyCodes() {
    setCopying(true);
    setNotice(undefined);
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setNotice('copied');
      onSaved?.();
    } catch {
      setNotice('copyError');
    } finally {
      setCopying(false);
    }
  }

  function download() {
    try {
      const { content, filename } = createBackupCodeFile({ account, codes, issuedAt, locale, timeZone });
      const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
      try { downloadTotpFile(url, filename); } finally { window.setTimeout(() => URL.revokeObjectURL(url), 30000); }
      setNotice('downloaded');
      onSaved?.();
    } catch {
      setNotice('downloadError');
    }
  }

  return <>
    <TotpAlert title={onSaved ? copy.savePrivately : copy.oldInvalid} warning>
      {onSaved ? copy.lock : copy.oldInvalidHelp}
    </TotpAlert>
    <div className="totp-backup-sheet">
      <ul aria-label={copy.backup} className="totp-backup-codes" role="list">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <div className="totp-inline-actions totp-backup-actions">
        <Button variant="secondary" disabled={disabled || copying} onClick={() => void copyCodes()}>
          {notice === 'copied' ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          {notice === 'copied' ? copy.copied : copy.copyCodes}
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={download}><DownloadIcon aria-hidden="true" />{copy.downloadCodes}</Button>
      </div>
    </div>
    {notice === 'copyError' || notice === 'downloadError'
      ? <TotpAlert title={copy.error}>{notice === 'copyError' ? copy.backupCopyError : copy.downloadError}</TotpAlert>
      : <span aria-live="polite" className={visibleNote ? 'totp-action-note ui-muted' : 'sr-only'}>
        {notice === 'copied' ? copy.copied : visibleNote}
      </span>}
  </>;
}

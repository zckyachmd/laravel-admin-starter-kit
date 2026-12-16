import { PasswordInput } from '@/components/password-input';
import { passkeysCopy as enPasskeysCopy } from '@/locales/en/passkeys';
import { passkeysCopy as idPasskeysCopy } from '@/locales/id/passkeys';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Fingerprint, KeyRound, Laptop, LoaderCircle } from 'lucide-react';
import { accountLayoutCopy } from '@/locales/account';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import './passkey-panel.css';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { browserSupportsPasskeys, enrollPasskey, listPasskeys, removePasskey, type AccountPasskey } from '../api/passkeys-api';

export function PasskeyPanel({ locale, disabled, running, run, expireSession }: {
  locale: Locale; disabled: boolean; running: boolean;
  run: (request: () => Promise<void>) => Promise<void>; expireSession: () => void;
}) {
  const t = locale === 'id' ? idPasskeysCopy : enPasskeysCopy;
  const common = accountLayoutCopy[locale];
  const [open, setOpen] = useState(false);
  const description = useId();
  const id = useId();
  const [keys, setKeys] = useState<AccountPasskey[]>();
  const [selected, setSelected] = useState<AccountPasskey>();
  const [adding, setAdding] = useState(false);
  const [devicePhase, setDevicePhase] = useState<'device' | 'saving'>();
  const waiting = devicePhase !== undefined;
  const handlingOnDevice = devicePhase === 'device';
  const [name, setName] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [listError, setListError] = useState(false);
  const focusTarget = useRef<HTMLInputElement>(null);
  const addAction = useRef<HTMLButtonElement>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<{ message: string }>();
  const nativePrompt = useRef(false);
  const request = useRef<AbortController | undefined>(undefined);
  const expire = useEffectEvent(expireSession);
  useEffect(() => { if (adding || selected) focusTarget.current?.focus(); }, [adding, selected]);
  const supported = browserSupportsPasskeys();

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    listPasskeys(controller.signal).then((data) => {
      if (!controller.signal.aborted) { setKeys(data); setListError(false); }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      else setListError(true);
    });
    return () => controller.abort();
  }, [revision, open]);

  function execute(operation: (signal: AbortSignal) => Promise<void>, message: string) {
    if (disabled || request.current) return;
    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      setNotice(undefined);
      setPasswordError(false);
      try {
        await operation(controller.signal);
        if (controller.signal.aborted) return;
        toast.success(message);
        setAdding(false);
        setSelected(undefined);
        setName('');
        setRevision((value) => value + 1);
        requestAnimationFrame(() => addAction.current?.focus());
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiHttpError && error.status === 401) {
          expireSession();
          return;
        }
        const status = error instanceof ApiHttpError ? error.status : undefined;
        const detail = error instanceof DOMException && error.name === 'NotAllowedError' ? t.canceled
          : status === 409 ? (keys && keys.length >= 10 ? t.limit : t.expired) : status === 419 ? authCopy[locale].csrf
            : status === 429 ? authCopy[locale].limited : t.failure;
        if (status === 422 && (selected || !nativePrompt.current)) setPasswordError(true);
        else setNotice({ message: detail });
      } finally {
        setDevicePhase(undefined);
        nativePrompt.current = false;
        request.current = undefined;
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    form.reset();
    if (selected) execute((signal) => removePasskey(selected.id, password, signal), t.removed);
    else if (supported && adding) execute((signal) => enrollPasskey(name.trim(), password, signal, (phase) => {
      nativePrompt.current = true;
      if (phase === 'device') {
        // Release the document's modal focus trap before handing control to
        // WebAuthn. Extension-owned pickers can render outside our dialog.
        flushSync(() => setDevicePhase(phase));
      } else setDevicePhase(phase);
    }), t.saved);
  }

  return <section className="account-row" aria-labelledby={id}>
    <span className="account-row-icon"><Fingerprint aria-hidden="true" /></span>
    <span className="account-row-copy"><strong id={id}>{t.title}</strong><small>{t.summary}</small></span>
    <Dialog open={open} modal={!handlingOnDevice} onOpenChange={(value) => {
      if (running || request.current) return;
      setOpen(value);
      setAdding(false);
      setSelected(undefined);
      setNotice(undefined);
      setPasswordError(false);
      setName('');
      if (!value) { setKeys(undefined); setListError(false); }
    }}>
      <DialogTrigger asChild><Button variant="secondary" disabled={disabled}>{t.manage}</Button></DialogTrigger>
      <DialogContent placement="responsive" className="passkey-dialog" aria-describedby={description}
        onOpenAutoFocus={(event) => { if (handlingOnDevice) event.preventDefault(); }}
        onCloseAutoFocus={(event) => { if (request.current) event.preventDefault(); }}>
        <DialogHeader title={waiting ? t.deviceTitle : selected ? t.confirm(selected.name) : adding ? t.enroll : t.manage} closeLabel={common.close} />
        <DialogDescription id={description} className="passkey-description">
          {waiting ? t.deviceHelp : selected ? t.removeHelp : adding ? t.enrollHelp : t.description}
        </DialogDescription>
        {!adding && !selected ? <>
          <div className="passkey-body">
            {!supported && <Alert variant="warning"><AlertDescription>{t.unsupported}</AlertDescription></Alert>}
            {listError ? <Alert variant="destructive"><AlertDescription>{t.unavailable}</AlertDescription></Alert>
              : !keys ? <div className="passkey-list">
                <span className="sr-only" role="status">{t.loading}</span>
                {[0, 1].map((row) => <div key={row} className="passkey-row" aria-hidden="true">
                  <Skeleton className="size-9" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-7 w-12" />
                </div>)}
              </div>
              : keys.length ? <>
                <div className="passkey-list-label"><strong>{t.registered}</strong><span>{t.count(keys.length)}</span></div>
                <ul className="passkey-list">{keys.map((key) => <li key={key.id} className="passkey-row">
                  <span className="passkey-emblem"><KeyRound size={17} aria-hidden="true" /></span>
                  <strong>{key.name}</strong>
                  <Button variant="ghost" className="passkey-remove" disabled={disabled}
                    aria-label={`${t.remove} · ${key.name}`} onClick={() => setSelected(key)}>{t.remove}</Button>
                </li>)}</ul>
              </> : <div className="passkey-empty">
                <span className="passkey-emblem"><KeyRound size={20} aria-hidden="true" /></span>
                <strong>{t.empty}</strong><p>{t.emptyHelp}</p>
              </div>}
            {!!keys && keys.length >= 10 && <p className="passkey-note">{t.limit}</p>}
          </div>
          <footer className="passkey-footer">
            <DialogClose asChild><Button variant="secondary">{common.close}</Button></DialogClose>
            {listError && <Button onClick={() => { setListError(false); setRevision((current) => current + 1); }}>{t.retry}</Button>}
            {supported && !listError && keys && keys.length < 10 && <Button ref={addAction} disabled={disabled}
              onClick={() => setAdding(true)}>{t.enroll}</Button>}
          </footer>
        </> : <form method="post" className="passkey-form" onSubmit={submit} aria-busy={running}>
          <div className="passkey-body">
            {waiting ? <div className="passkey-empty" role="status">
              <span className="passkey-emblem"><LoaderCircle className="motion-safe:animate-spin" size={20} aria-hidden="true" /></span>
              <strong>{devicePhase === 'device' ? t.working : t.saving}</strong><p>{t.keepOpen}</p>
            </div> : <>
              {adding && <label className="ui-field"><span>{t.name}</span>
                <input ref={focusTarget} className="ui-input" name="name" type="text" maxLength={64} required disabled={disabled}
                  placeholder={t.example} value={name} onChange={(event) => setName(event.currentTarget.value)} />
              </label>}
              <div className="ui-field"><label htmlFor={id + '-password'}>{t.password}</label>
                <PasswordInput ref={selected ? focusTarget : undefined} id={id + '-password'} locale={locale} name="password"
                  autoComplete="current-password" required disabled={disabled} aria-invalid={passwordError || undefined}
                  aria-describedby={passwordError ? id + '-password-error' : undefined} onChange={() => setPasswordError(false)} />
                {passwordError && <p className="passkey-field-error" id={id + '-password-error'} role="alert">{t.checkPassword}</p>}
              </div>
              {adding && <p className="passkey-note"><Laptop size={17} aria-hidden="true" />{t.deviceHint}</p>}
              {notice && <Alert variant="destructive"><AlertDescription>{notice.message}</AlertDescription></Alert>}
            </>}
          </div>
          <footer className="passkey-footer">
            {!waiting && <Button variant="secondary" disabled={running} onClick={() => {
              setAdding(false); setSelected(undefined); setName(''); setNotice(undefined); setPasswordError(false);
              requestAnimationFrame(() => addAction.current?.focus());
            }}>{t.cancel}</Button>}
            {devicePhase === 'device' && <Button variant="secondary" onClick={() => request.current?.abort()}>{t.cancel}</Button>}
            {devicePhase !== 'device' && <Button type="submit" className={selected ? 'passkey-remove-confirm' : undefined} disabled={disabled || waiting}>
              {waiting ? t.saving : selected ? t.removeConfirm : notice ? t.retry : t.continue}
            </Button>}
          </footer>
        </form>}
      </DialogContent>
    </Dialog>
  </section>;
}

import { PasswordInput } from '@/components/password-input';
import { passkeysCopy as copy } from '@/locales/passkeys';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Fingerprint } from 'lucide-react';
import { accountLayoutCopy } from '@/locales/account';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { browserSupportsPasskeys, enrollPasskey, listPasskeys, removePasskey, verifyPasskey, type AccountPasskey } from '../api/passkeys-api';

export function PasskeyPanel({ locale, disabled, running, run, expireSession }: {
  locale: Locale; disabled: boolean; running: boolean;
  run: (request: () => Promise<void>) => Promise<void>; expireSession: () => void;
}) {
  const t = copy[locale];
  const common = accountLayoutCopy[locale];
  const [open, setOpen] = useState(false);
  const description = useId();
  const id = useId();
  const [keys, setKeys] = useState<AccountPasskey[]>();
  const [selected, setSelected] = useState<AccountPasskey>();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();
  const request = useRef<AbortController | undefined>(undefined);
  const expire = useEffectEvent(expireSession);
  const unavailable = useEffectEvent(() => setNotice({ error: true, message: t.unavailable }));
  const supported = browserSupportsPasskeys();

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    listPasskeys(controller.signal).then((data) => {
      if (!controller.signal.aborted) setKeys(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      else unavailable();
    });
    return () => controller.abort();
  }, [revision, open]);

  function execute(operation: (signal: AbortSignal) => Promise<void>, message: string, refresh: boolean) {
    if (disabled || request.current) return;
    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      setNotice(undefined);
      try {
        await operation(controller.signal);
        if (controller.signal.aborted) return;
        setNotice({ error: false, message });
        if (refresh) { setSelected(undefined); setRevision((value) => value + 1); }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiHttpError && error.status === 401) {
          expireSession();
          return;
        }
        const status = error instanceof ApiHttpError ? error.status : undefined;
        const detail = error instanceof DOMException && error.name === 'NotAllowedError' ? t.canceled
          : status === 409 ? t.limit : status === 419 ? authCopy[locale].csrf
            : status === 429 ? authCopy[locale].limited : t.failure;
        setNotice({ error: true, message: detail });
      } finally {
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
    if (selected) execute((signal) => removePasskey(selected.id, password, signal), t.removed, true);
    else if (supported) execute((signal) => enrollPasskey(String(data.get('name') ?? ''), password, signal), t.saved, true);
  }

  return <section className="ui-panel account-security-card" aria-labelledby={id}>
    <div className="account-row">
      <span className="account-row-icon"><Fingerprint aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={id}>{t.title}</strong><small>{t.description}</small></span>
      <Dialog open={open} onOpenChange={(value) => { if (!running) { setOpen(value); setSelected(undefined); } }}>
        <DialogTrigger asChild><Button variant="secondary" disabled={disabled}>{t.manage}</Button></DialogTrigger>
        <DialogContent aria-describedby={description}>
          <DialogHeader title={t.title} closeLabel={common.close} />
          <div className="account-dialog-body" aria-busy={running}>
            <DialogDescription id={description}>{t.description}</DialogDescription>
            {!supported && <Alert variant="warning"><AlertDescription>{t.unsupported}</AlertDescription></Alert>}
            {keys?.length ? <ul className="mt-3">
              {keys.map((key) => <li key={key.id} className="account-row">
                <span className="account-row-icon"><Fingerprint aria-hidden="true" /></span>
                <strong className="account-row-copy">{key.name}</strong>
                <Button variant="secondary" className="account-danger" disabled={disabled}
                  aria-label={`${t.remove} · ${key.name}`} onClick={() => setSelected(key)}>{t.remove}</Button>
              </li>)}
            </ul> : <p className="ui-muted mt-3">{keys ? t.empty : notice?.error ? '' : t.loading}</p>}
            {!keys && !notice?.error && <Skeleton className="mt-2 h-8 w-full" />}
            {supported && !!keys?.length && !selected && <Button variant="secondary" className="mt-2" disabled={disabled}
              onClick={() => execute(verifyPasskey, t.verified, false)}>{t.verify}</Button>}
            {selected ? <form key={selected.id} method="post" className="ui-form" onSubmit={submit}>
              <strong>{t.confirm(selected.name)}</strong>
              <div className="ui-field"><label htmlFor="remove-passkey-password">{t.password}</label>
                <PasswordInput id="remove-passkey-password" locale={locale} name="password" autoComplete="current-password" required disabled={disabled} />
              </div>
              <div className="account-dialog-footer">
                <Button variant="secondary" disabled={disabled} onClick={() => setSelected(undefined)}>{t.cancel}</Button>
                <Button type="submit" className="account-danger" variant="secondary" disabled={disabled}>{t.remove}</Button>
              </div>
            </form> : supported && keys && keys.length < 10 && <form method="post" className="ui-form" onSubmit={submit}>
              <label className="ui-field"><span>{t.name}</span>
                <input className="ui-input" name="name" type="text" maxLength={64} required disabled={disabled} />
              </label>
              <div className="ui-field"><label htmlFor="enroll-passkey-password">{t.password}</label>
                <PasswordInput id="enroll-passkey-password" locale={locale} name="password" autoComplete="current-password" required disabled={disabled} />
              </div>
              <div className="account-dialog-footer"><Button type="submit" disabled={disabled}>{t.enroll}</Button></div>
            </form>}
            {running && <p className="ui-muted" role="status">{t.working}</p>}
            {notice && <Alert className="mt-2" variant={notice.error ? 'destructive' : 'success'} role={notice.error ? 'alert' : 'status'}>
              <AlertDescription>{notice.message}</AlertDescription></Alert>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  </section>;
}

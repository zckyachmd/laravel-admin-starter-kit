import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/ui/inline-confirmation';
import { IdentityError } from '@/features/auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { browserSupportsPasskeys, enrollPasskey, listPasskeys, removePasskey, verifyPasskey, type AccountPasskey } from '../api/passkeys-api';

const copy = {
  en: {
    title: 'Passkeys', description: 'Register, check or remove a passkey while signed in. Keep your password and any required authenticator available.',
    unsupported: 'This browser cannot create or check passkeys on this connection.', loading: 'Loading passkeys…', empty: 'No passkeys registered.',
    name: 'Passkey name', password: 'Current password', enroll: 'Add passkey', verify: 'Check a passkey', remove: 'Remove',
    confirm: (name: string) => `Remove “${name}” from your account?`, cancel: 'Cancel', working: 'Waiting for passkey request…',
    saved: 'Passkey added.', verified: 'Your passkey works.', removed: 'Passkey removed.',
    failure: 'The passkey request could not be confirmed. Start a new request.',
    canceled: 'The browser request was canceled or expired.', checkPassword: 'Check your current password and try again.',
    unavailable: 'Passkeys are unavailable on this connection.', limit: 'Request expired or no more passkeys can be added.',
  },
  id: {
    title: 'Passkey', description: 'Daftarkan, periksa, atau hapus passkey setelah masuk. Tetap siapkan kata sandi dan autentikator jika diwajibkan.',
    unsupported: 'Browser ini tidak dapat membuat atau memeriksa passkey pada koneksi ini.', loading: 'Memuat passkey…', empty: 'Belum ada passkey terdaftar.',
    name: 'Nama passkey', password: 'Kata sandi saat ini', enroll: 'Tambah passkey', verify: 'Periksa passkey', remove: 'Hapus',
    confirm: (name: string) => `Hapus “${name}” dari akun Anda?`, cancel: 'Batal', working: 'Menunggu permintaan passkey…',
    saved: 'Passkey ditambahkan.', verified: 'Passkey Anda berfungsi.', removed: 'Passkey dihapus.',
    failure: 'Permintaan passkey tidak dapat dikonfirmasi. Mulai permintaan baru.',
    canceled: 'Permintaan browser dibatalkan atau kedaluwarsa.', checkPassword: 'Periksa kata sandi saat ini dan coba lagi.',
    unavailable: 'Passkey tidak tersedia pada koneksi ini.', limit: 'Permintaan berakhir atau batas jumlah passkey tercapai.',
  },
};

export function PasskeyPanel({ locale, disabled, running, run, expireSession }: {
  locale: Locale; disabled: boolean; running: boolean;
  run: (request: () => Promise<void>) => Promise<void>; expireSession: () => void;
}) {
  const t = copy[locale];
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
    const controller = new AbortController();
    listPasskeys(controller.signal).then((data) => {
      if (!controller.signal.aborted) setKeys(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof IdentityError && error.status === 401) expire();
      else unavailable();
    });
    return () => controller.abort();
  }, [revision]);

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
        if (error instanceof IdentityError && error.status === 401) {
          expireSession();
          return;
        }
        const status = error instanceof IdentityError ? error.status : undefined;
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

  return <section className="portal-panel" aria-labelledby={id} aria-busy={running}>
    <h2 id={id}>{t.title}</h2>
    <p>{t.description}</p>
    {!supported && <p className="portal-muted">{t.unsupported}</p>}
    {keys?.length ? <ul className="mt-3 grid gap-2">
      {keys.map((key) => <li key={key.id} className="flex flex-wrap items-center justify-between gap-2">
        <span className="wrap-anywhere">{key.name}</span>
        <Button variant="secondary" disabled={disabled}
          aria-label={`${t.remove} · ${key.name}`} onClick={() => setSelected(key)}>{t.remove}</Button>
      </li>)}
    </ul> : <p className="portal-muted">{keys ? t.empty : notice?.error ? '' : t.loading}</p>}
    {supported && !!keys?.length && <Button variant="secondary" className="mt-3" disabled={disabled}
      onClick={() => execute(verifyPasskey, t.verified, false)}>{t.verify}</Button>}

    {selected ? <InlineConfirmation prompt={t.confirm(selected.name)}>
      <form key={selected.id} method="post" className="portal-form" onSubmit={submit}>
        <label className="portal-field"><span>{t.password}</span>
          <input className="portal-input" name="password" type="password" autoComplete="current-password" required disabled={disabled} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={disabled} onClick={() => setSelected(undefined)}>{t.cancel}</Button>
          <Button type="submit" disabled={disabled}>{t.remove}</Button>
        </div>
      </form>
    </InlineConfirmation> : supported && keys && keys.length < 10 && (
      <form method="post" className="portal-form" onSubmit={submit}>
        <label className="portal-field"><span>{t.name}</span>
          <input className="portal-input" name="name" type="text" maxLength={64} required disabled={disabled} />
        </label>
        <label className="portal-field"><span>{t.password}</span>
          <input className="portal-input" name="password" type="password" autoComplete="current-password" required disabled={disabled} />
        </label>
        <Button type="submit" disabled={disabled}>{t.enroll}</Button>
      </form>
    )}
    {running && <p className="portal-muted" role="status">{t.working}</p>}
    {notice && <p className={notice.error ? 'portal-error' : 'portal-muted'}
      role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
  </section>;
}

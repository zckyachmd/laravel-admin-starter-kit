import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { cancelTotpEnrollment, confirmTotpEnrollment, startTotpEnrollment } from '../api/totp-enrollment-api';

const copy = {
  en: {
    title: 'Authenticator app', description: 'Add a second step to sign-in. Have an authenticator app ready.',
    enabled: 'Your authenticator is enabled.', unavailable: 'This account’s authenticator cannot be set up here.',
    password: 'Current password', start: 'Show setup key', key: 'Setup key',
    instructions: 'Enter this key in your authenticator app as a time-based account. Then enter its six-digit code.',
    expires: 'This setup expires in five minutes.',
    code: 'Authenticator code', confirm: 'Enable and sign in again', cancel: 'Cancel setup',
    next: 'Enabling the authenticator signs this account out of all sessions. Use a new code when you sign in.',
    expired: 'Setup ended. Enter your password again to start over.',
    invalidPassword: 'The password did not match.', invalidCode: 'That code didn’t work. Enter a new code.',
    failed: 'The request could not be completed. Try again.',
  },
  id: {
    title: 'Aplikasi autentikator', description: 'Tambahkan langkah kedua saat masuk. Siapkan aplikasi autentikator.',
    enabled: 'Autentikator Anda aktif.', unavailable: 'Autentikator untuk akun ini tidak dapat diatur di sini.',
    password: 'Kata sandi saat ini', start: 'Tampilkan kunci penyiapan', key: 'Kunci penyiapan',
    instructions: 'Masukkan kunci ini di aplikasi autentikator sebagai akun berbasis waktu. Lalu masukkan kode enam digit.',
    expires: 'Penyiapan ini berakhir dalam lima menit.',
    code: 'Kode autentikator', confirm: 'Aktifkan dan masuk lagi', cancel: 'Batalkan penyiapan',
    next: 'Mengaktifkan autentikator mengakhiri semua sesi akun ini. Gunakan kode baru saat masuk.',
    expired: 'Penyiapan berakhir. Masukkan kata sandi lagi untuk memulai kembali.',
    invalidPassword: 'Kata sandi tidak cocok.', invalidCode: 'Kode tidak cocok. Masukkan kode baru.',
    failed: 'Permintaan belum dapat diselesaikan. Coba lagi.',
  },
};

export function TotpEnrollmentPanel({ status, locale, controlsDisabled, running, run, onEnrolled, expireSession }: {
  status: 'available' | 'enrolled' | 'unavailable';
  locale: Locale; controlsDisabled: boolean; running: boolean;
  run: (action: () => Promise<void>) => Promise<void>; onEnrolled: () => void; expireSession: () => void;
}) {
  const t = copy[locale];
  const id = useId();
  const [setup, setSetup] = useState<{ secret: string; expiresAt: number }>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!setup) return;
    const timer = setTimeout(() => {
      setSetup(undefined);
      setError(t.expired);
    }, Math.max(0, setup.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [setup, t.expired]);

  function handleFailure(failure: unknown, invalid: string) {
    const status = failure instanceof ApiHttpError ? failure.status : undefined;
    if (status === 401 || status === 403 || status === 404) setSetup(undefined);
    if (status === 401) expireSession();
    else if (status === 409) {
      setSetup(undefined);
      setError(t.expired);
    } else {
      setError(status === 422 ? invalid
        : status === 419 ? authCopy[locale].csrf
        : status === 429 ? authCopy[locale].limited : t.failed);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || status !== 'available') return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = String(fields.get(setup ? 'code' : 'password') ?? '');
    void run(async () => {
      form.reset();
      setError(undefined);
      try {
        if (setup) {
          await confirmTotpEnrollment(value);
          setSetup(undefined);
          onEnrolled();
        } else {
          const { secret, expires_in: seconds } = await startTotpEnrollment(value);
          setSetup({ secret, expiresAt: Date.now() + seconds * 1000 });
        }
      } catch (failure) {
        handleFailure(failure, setup ? t.invalidCode : t.invalidPassword);
      }
    });
  }

  function cancel() {
    if (controlsDisabled) return;
    setSetup(undefined);
    setError(undefined);
    void run(async () => {
      try { await cancelTotpEnrollment(); }
      catch (failure) { handleFailure(failure, t.failed); }
    });
  }

  return <section className="portal-panel" aria-labelledby={id}>
    <h2 id={id}>{t.title}</h2>
    {status === 'enrolled' ? <p>{t.enabled}</p>
      : status === 'unavailable' ? <p>{t.unavailable}</p> : <>
        <p>{setup ? t.instructions : t.description}</p>
        <form key={setup ? 'confirm' : 'start'} method="post" className="portal-form" onSubmit={submit} aria-busy={running}>
          {setup ? <>
            <div><strong>{t.key}</strong><p className="wrap-anywhere"><code>{setup.secret}</code></p><p>{t.expires}</p></div>
            <label className="portal-field">
              <span>{t.code}</span>
              <input className="portal-input" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" maxLength={6} disabled={controlsDisabled} required />
            </label>
            <p>{t.next}</p>
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{t.confirm}</button>
            <button className="portal-secondary" type="button" disabled={controlsDisabled} onClick={cancel}>{t.cancel}</button>
          </> : <>
            <label className="portal-field">
              <span>{t.password}</span>
              <input className="portal-input" name="password" type="password" autoComplete="current-password"
                disabled={controlsDisabled} required />
            </label>
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{t.start}</button>
          </>}
        </form>
        {error && <p className="portal-error" role="alert">{error}</p>}
      </>}
  </section>;
}

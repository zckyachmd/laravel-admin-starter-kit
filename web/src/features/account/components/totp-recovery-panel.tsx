import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { rotateTotpRecoveryCodes } from '../api/totp-recovery-api';

const copy = {
  en: {
    title: 'Authenticator backup codes',
    description: 'Use a backup code if you cannot open your authenticator app. Generating a new set invalidates previous backup codes.',
    password: 'Current password', code: 'Fresh authenticator code', generate: 'Generate new backup codes',
    generating: 'Generating…', save: 'Save these codes somewhere private. Each code works once and this list cannot be retrieved later.',
    acknowledge: 'I saved my backup codes', failed: 'We couldn’t confirm your codes. Use your authenticator and try again with a new code.',
    invalid: 'Check your current password and enter a fresh authenticator code.',
  },
  id: {
    title: 'Kode cadangan autentikator',
    description: 'Gunakan kode cadangan jika aplikasi autentikator tidak bisa dibuka. Membuat set baru membatalkan kode cadangan sebelumnya.',
    password: 'Kata sandi saat ini', code: 'Kode baru dari autentikator', generate: 'Buat kode cadangan baru',
    generating: 'Membuat…', save: 'Simpan kode ini di tempat yang aman. Setiap kode hanya bisa dipakai sekali dan daftar ini tidak bisa dibuka kembali.',
    acknowledge: 'Saya sudah menyimpan kode', failed: 'Kode belum dapat dikonfirmasi. Gunakan autentikator dan coba lagi dengan kode baru.',
    invalid: 'Periksa kata sandi saat ini dan gunakan kode baru dari autentikator.',
  },
};

export function TotpRecoveryPanel({ locale, disabled, running, run, expireSession }: {
  locale: Locale;
  disabled: boolean;
  running: boolean;
  run: (save: () => Promise<void>) => Promise<void>;
  expireSession: () => void;
}) {
  const t = copy[locale];
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const results = useRef<HTMLParagraphElement>(null);
  const [codes, setCodes] = useState<string[]>();
  const [error, setError] = useState<string>();
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const clear = () => {
      request.current?.abort();
      request.current = null;
      setCodes(undefined);
    };
    window.addEventListener('pagehide', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      request.current?.abort();
      request.current = null;
    };
  }, []);

  useEffect(() => {
    if (codes) results.current?.focus();
  }, [codes]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || request.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    const code = String(fields.get('code') ?? '');
    form.reset();
    setError(undefined);
    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      try {
        const next = await rotateTotpRecoveryCodes(password, code, controller.signal);
        if (!controller.signal.aborted) setCodes(next);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiHttpError && failure.status === 401) expireSession();
        else if (failure instanceof ApiHttpError && failure.status === 422) setError(t.invalid);
        else {
          const reason = authError(failure, 'checkFailed');
          setError(reason === 'checkFailed' ? t.failed : authCopy[locale][reason]);
        }
      } finally {
        if (request.current === controller) request.current = null;
      }
    });
  }

  return (
    <section className="portal-panel" aria-labelledby={title}>
      <h2 id={title} ref={heading} tabIndex={-1}>{t.title}</h2>
      {codes ? (
        <>
          <p ref={results} tabIndex={-1}>{t.save}</p>
          <ul aria-label={t.title} className="my-3 grid gap-2 font-mono sm:grid-cols-2">
            {codes.map((code) => <li key={code}>{code}</li>)}
          </ul>
          <button className="portal-button" type="button" onClick={() => {
            setCodes(undefined);
            heading.current?.focus();
          }}>{t.acknowledge}</button>
        </>
      ) : (
        <>
          <p>{t.description}</p>
          <form method="post" className="portal-form" onSubmit={submit} aria-busy={running}>
            <label className="portal-field"><span>{t.password}</span>
              <input className="portal-input" name="password" type="password" autoComplete="current-password" required disabled={disabled} />
            </label>
            <label className="portal-field"><span>{t.code}</span>
              <input className="portal-input" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
                autoComplete="one-time-code" required disabled={disabled} />
            </label>
            <button className="portal-button" type="submit" disabled={disabled}>{running ? t.generating : t.generate}</button>
          </form>
          {error && <p className="portal-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}

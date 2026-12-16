import { ResendRegistration } from './resend-registration';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { verifyRegistration } from '../api/registration-api';
import { AuthFooter } from './auth-footer';
import { AuthHeader } from './auth-header';
import { AuthNotice } from './auth-notice';
import { showAuthRateLimit } from '../hooks/use-auth-cooldown';

export function RegistrationVerification({ locale, onChangeLocale, onContinue }: {
  locale: Locale; onChangeLocale: (locale: Locale) => void; onContinue: () => void;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof verifyRegistration>>>();
  const announced = useRef(false);
  useEffect(() => {
    if (result !== 'limited' || announced.current) return;
    announced.current = true;
    showAuthRateLimit(locale);
  }, [locale, result]);
  const id = locale === 'id';
  useEffect(() => {
    let active = true;
    void verifyRegistration().then((outcome) => { if (active) setResult(outcome); });
    return () => { active = false; };
  }, []);

  const verified = result === 'verified';
  const message = result === 'verified' ? (id ? 'Email berhasil diverifikasi.' : 'Email verified.')
    : result === 'invalid' ? (id ? 'Tautan tidak valid atau kedaluwarsa.' : 'The link is invalid or expired.')
    : result === 'session' ? (id ? 'Verifikasi memerlukan akun yang didaftarkan. Masuk dan buka kembali tautannya.' : 'Sign in to the account you registered, then reopen the link.')
    : result === 'offline' ? (id ? 'Koneksi terputus. Buka kembali tautan setelah tersambung.' : 'You’re offline. Reopen the link when connected.')
    : (id ? 'Verifikasi belum tersedia. Buka kembali tautan nanti.' : 'Verification is temporarily unavailable. Reopen the link later.');

  return <div className="auth auth--design auth--recovery-complete" lang={locale}>
    <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={false} />
    <main className="auth-content"><section className="auth-card" aria-labelledby="registration-verification-title"><div className="auth-body">
      <h1 id="registration-verification-title" className="ui-title">{id ? 'Verifikasi email' : 'Email verification'}</h1>
      {result === undefined ? <p className="ui-muted" role="status">{id ? 'Memeriksa tautan…' : 'Checking the link…'}</p>
        : <>{result !== 'limited' && <AuthNotice tone={verified ? 'success' : 'destructive'}>{message}</AuthNotice>}
          {result === 'invalid' && <ResendRegistration locale={locale} />}
          <Button onClick={onContinue}>{id ? 'Lanjutkan' : 'Continue'}</Button></>}
    </div></section></main>
    <AuthFooter locale={locale} />
  </div>;
}

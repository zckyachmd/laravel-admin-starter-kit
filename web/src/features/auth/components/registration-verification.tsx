import { ResendRegistration } from './resend-registration';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { verifyRegistration } from '../api/registration-api';
import { AuthFooter } from './auth-footer';
import { AuthHeader } from './auth-header';
import { AuthNotice } from './auth-notice';

export function RegistrationVerification({ locale, onChangeLocale, onContinue }: {
  locale: Locale; onChangeLocale: (locale: Locale) => void; onContinue: () => void;
}) {
  const [result, setResult] = useState<boolean>();
  const id = locale === 'id';
  useEffect(() => {
    let active = true;
    void verifyRegistration().then((valid) => { if (active) setResult(valid); });
    return () => { active = false; };
  }, []);

  return <div className="auth auth--design auth--recovery-complete" lang={locale}>
    <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={false} />
    <main className="auth-content"><section className="auth-card" aria-labelledby="registration-verification-title"><div className="auth-body">
      <h1 id="registration-verification-title" className="ui-title">{id ? 'Verifikasi email' : 'Email verification'}</h1>
      {result === undefined ? <p className="ui-muted" role="status">{id ? 'Memeriksa tautan…' : 'Checking the link…'}</p>
        : <><AuthNotice tone={result ? 'success' : 'destructive'}>{result
          ? (id ? 'Email berhasil diverifikasi.' : 'Email verified.')
          : (id ? 'Tautan tidak valid atau kedaluwarsa. Pastikan Anda masuk dengan akun yang didaftarkan.' : 'The link is invalid or expired. Make sure you signed in to the account you registered.')}</AuthNotice>
          {!result && <ResendRegistration locale={locale} />}
          <Button onClick={onContinue}>{id ? 'Lanjutkan' : 'Continue'}</Button></>}
    </div></section></main>
    <AuthFooter locale={locale} />
  </div>;
}

import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { PasswordInput } from '@/components/password-input';
import { AuthBackButton } from '../components/auth-back-button';
import { AuthFooter } from '../components/auth-footer';
import { AuthHeader } from '../components/auth-header';
import { AuthNotice } from '../components/auth-notice';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCopy } from '@/locales/auth';
import { workspacePaths } from '@/app/portal-paths';
import { registerAccount } from '../api/registration-api';

export function RegistrationPage() {
  const [search, setSearch] = useSearchParams();
  const locale = useAuthLocale(search.get('lang'));
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const id = locale === 'id';
  const login = workspacePaths.login + `?lang=${locale}`;
  const title = done ? (id ? 'Periksa email Anda' : 'Check your email') : (id ? 'Buat akun' : 'Create an account');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const get = (name: string) => String(fields.get(name) ?? '');
    if (get('password') !== get('password_confirmation')) {
      setError(id ? 'Konfirmasi kata sandi tidak cocok.' : 'The passwords do not match.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const status = await registerAccount({
        name: get('name'), username: get('username'), email: get('email'),
        password: get('password'), password_confirmation: get('password_confirmation'),
      });
      if (status === 202) setDone(true);
      else if (status === 422) setError(id ? 'Periksa format data dan kata sandi.' : 'Check your details and password.');
      else throw new Error('Registration unavailable');
    } catch {
      setError(id ? 'Pendaftaran belum bisa diproses. Coba lagi nanti.' : 'Registration is temporarily unavailable. Try again later.');
    } finally { setBusy(false); }
  }

  return <div className="auth auth--design auth--recovery-complete" lang={locale}>
    <a className="auth-skip" href="#registration">{authCopy[locale].skip}</a>
    <AuthHeader locale={locale} disabled={busy} onChangeLocale={(lang) => { rememberAuthLocale(lang); setSearch({ lang }, { replace: true }); }} />
    <main className="auth-content" id="registration" tabIndex={-1}>
      <section className="auth-card" aria-labelledby="registration-title"><div className="auth-body">
        {!done && <AuthBackButton className="auth-back--top" disabled={busy} onClick={() => void navigate(login)}>{id ? 'Kembali ke masuk' : 'Back to sign in'}</AuthBackButton>}
        <h1 className="ui-title" id="registration-title">{title}</h1>
        {done ? <><p className="ui-muted" role="status">{id
          ? 'Jika akun berhasil dibuat, tautan verifikasi akan masuk ke email Anda. Buka tautannya, lalu masuk.'
          : 'If we created your account, you’ll get a verification email. Open the link, then sign in.'}</p>
          <Link className="ui-button w-full" to={login}>{authCopy[locale].signIn}</Link></>
        : <><p className="ui-muted">{id ? 'Verifikasi email, lalu minta akses ke ruang kerja.' : 'Verify your email, then request workspace access.'}</p>
          {error && <AuthNotice tone="destructive">{error}</AuthNotice>}
          <form className="ui-form" method="post" onSubmit={(event) => void submit(event)} aria-busy={busy}>
            <Field><FieldLabel htmlFor="registration-name">{id ? 'Nama lengkap' : 'Full name'}</FieldLabel>
              <input id="registration-name" className="ui-input" name="name" autoComplete="name" maxLength={255} readOnly={busy} required /></Field>
            <Field><FieldLabel htmlFor="registration-username">{id ? 'Nama pengguna' : 'Username'}</FieldLabel>
              <input id="registration-username" className="ui-input" name="username" autoComplete="username" minLength={3} maxLength={32} readOnly={busy} required /></Field>
            <Field><FieldLabel htmlFor="registration-email">Email</FieldLabel>
              <input id="registration-email" className="ui-input" name="email" type="email" autoComplete="email" maxLength={254} readOnly={busy} required /></Field>
            <Field><FieldLabel htmlFor="registration-password">{id ? 'Kata sandi' : 'Password'}</FieldLabel>
              <PasswordInput id="registration-password" name="password" autoComplete="new-password" minLength={8} required locale={locale} readOnly={busy} /></Field>
            <Field><FieldLabel htmlFor="registration-password-confirmation">{id ? 'Konfirmasi kata sandi' : 'Confirm password'}</FieldLabel>
              <PasswordInput id="registration-password-confirmation" name="password_confirmation" autoComplete="new-password" required locale={locale} readOnly={busy} /></Field>
            <Button className="w-full" type="submit" disabled={busy}>{busy ? (id ? 'Mendaftarkan…' : 'Creating account…') : title}</Button>
          </form></>}
      </div></section>
    </main>
    <AuthFooter locale={locale} />
  </div>;
}

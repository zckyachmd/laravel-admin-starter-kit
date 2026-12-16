import { useState, type FormEvent } from 'react';
import { CircleCheck } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { PasswordInput } from '@/components/password-input';
import { AuthBackButton } from '../components/auth-back-button';
import { AuthLayout } from '../components/auth-layout';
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
  const title = done ? (id ? 'Pendaftaran diterima' : 'Registration submitted') : (id ? 'Buat akun' : 'Create an account');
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
        name: get('name'), email: get('email'),
        password: get('password'), password_confirmation: get('password_confirmation'),
      });
      if (status === 202) setDone(true);
      else if (status === 422) setError(id ? 'Periksa format data dan kata sandi.' : 'Check your details and password.');
      else throw new Error('Registration unavailable');
    } catch {
      setError(id ? 'Pendaftaran belum bisa diproses. Coba lagi nanti.' : 'Registration is temporarily unavailable. Try again later.');
    } finally { setBusy(false); }
  }

  return (
    <AuthLayout locale={locale} busy={busy} registrationComplete={done} onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      setSearch({ lang }, { replace: true });
    }}>
      {!done && <AuthBackButton className="auth-back--top" disabled={busy} onClick={() => void navigate(login)}>{id ? 'Kembali ke masuk' : 'Back to sign in'}</AuthBackButton>}
      {done ? <div className="auth-registration-result" role="status">
        <div className="auth-recovery-result-heading">
          <span className="auth-recovery-confirm-icon"><CircleCheck aria-hidden="true" size={20} /></span>
          <h1 className="ui-title" id="auth-title">{title}</h1>
        </div>
        <p className="ui-muted">{id ? 'Masuk dengan email dan kata sandi Anda.' : 'Sign in with your email and password.'}</p>
        <Link className="ui-button auth-registration-action" to={login}>{authCopy[locale].signIn}</Link>
      </div>
      : <><h1 className="ui-title" id="auth-title">{title}</h1>
        <p className="ui-muted">{id ? 'Buat akun untuk masuk dan meminta akses.' : 'Create an account to sign in and request access.'}</p>
        {error && <AuthNotice tone="destructive">{error}</AuthNotice>}
        <form className="ui-form" method="post" onSubmit={(event) => void submit(event)} aria-busy={busy}>
          <Field><FieldLabel htmlFor="registration-name">{id ? 'Nama lengkap' : 'Full name'}</FieldLabel>
            <input id="registration-name" className="ui-input" name="name" autoComplete="name" maxLength={255} readOnly={busy} required /></Field>
          <Field><FieldLabel htmlFor="registration-email">Email</FieldLabel>
            <input id="registration-email" className="ui-input" name="email" type="email" autoComplete="email" maxLength={254} readOnly={busy} required /></Field>
          <Field><FieldLabel htmlFor="registration-password">{id ? 'Kata sandi' : 'Password'}</FieldLabel>
            <PasswordInput id="registration-password" name="password" autoComplete="new-password" minLength={8} required locale={locale} readOnly={busy} /></Field>
          <Field><FieldLabel htmlFor="registration-password-confirmation">{id ? 'Konfirmasi kata sandi' : 'Confirm password'}</FieldLabel>
            <PasswordInput id="registration-password-confirmation" name="password_confirmation" autoComplete="new-password" required locale={locale} readOnly={busy} /></Field>
          <Button className="w-full" type="submit" disabled={busy}>{busy ? (id ? 'Mendaftarkan…' : 'Creating account…') : title}</Button>
        </form></>}
    </AuthLayout>
  );
}

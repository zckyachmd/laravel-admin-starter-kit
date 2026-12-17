import { useState, type FormEvent } from 'react';
import { CircleCheck } from 'lucide-react';
import { usePortalNavigate, usePortalSearchParams } from '@/lib/portal-routing';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { PasswordInput } from '@/components/password-input';
import { AuthBackButton } from '../components/auth-back-button';
import { AuthLayout } from '../components/auth-layout';
import { AuthNotice } from '../components/auth-notice';
import { authCopy } from '@/locales/auth';
import { parseLocale } from '@/locales';
import { ApiHttpError } from '@/lib/api/errors';
import { useAuthCooldown } from '../hooks/use-auth-cooldown';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { showAppToast } from '@/lib/app-toast';
import { workspacePaths } from '@/app/portal-paths';
import { registerAccount } from '../api/registration-api';

type RegistrationField = 'name' | 'email' | 'password' | 'password_confirmation';

export function RegistrationPage() {
  const [search, setSearch] = usePortalSearchParams();
  const language = parseLocale(search.get('lang'));
  const locale = useAuthLocale(language);
  const navigate = usePortalNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cooldown = useAuthCooldown(locale);
  const [invalid, setInvalid] = useState<RegistrationField[]>([]);
  const id = locale === 'id';
  const errors = id
    ? { name: 'Periksa nama lengkap Anda.', email: 'Masukkan alamat email yang valid.', password: 'Periksa persyaratan kata sandi.', password_confirmation: 'Kedua kata sandi harus sama.' }
    : { name: 'Check your full name.', email: 'Enter a valid email address.', password: 'Check the password requirements.', password_confirmation: 'The passwords must match.' };
  function fieldProps(field: RegistrationField) {
    const hasError = invalid.includes(field);
    return {
      'aria-invalid': hasError || undefined,
      'aria-describedby': hasError ? `registration-${field}-error` : undefined,
      onInput: () => setInvalid((current) => current.filter((key) => key !== field)),
    };
  }
  function fieldError(field: RegistrationField) {
    return invalid.includes(field) && <FieldError id={`registration-${field}-error`}>{errors[field]}</FieldError>;
  }
  function showFieldErrors(form: HTMLFormElement, fields: RegistrationField[]) {
    setInvalid(fields);
    const field = form.elements.namedItem(fields[0] ?? '');
    if (field instanceof HTMLInputElement) field.focus();
  }
  const login = workspacePaths.login + (language ? `?lang=${language}` : '');
  const title = id ? 'Buat akun' : 'Create an account';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cooldown.isBlocked()) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    const get = (name: string) => String(fields.get(name) ?? '');
    if (get('password') !== get('password_confirmation')) {
      showFieldErrors(form, ['password_confirmation']);
      return;
    }
    if (!cooldown.begin()) return;
    setInvalid([]);
    setBusy(true);
    try {
      const result = await registerAccount({
        name: get('name'), email: get('email'),
        password: get('password'), password_confirmation: get('password_confirmation'),
      });
      if (!cooldown.isActive()) return;
      if (result.status === 202) {
        showAppToast(id ? 'Pendaftaran diterima' : 'Registration submitted', {
          id: 'registration-submitted',
          icon: <CircleCheck aria-hidden="true" />,
          description: id ? 'Masuk dengan email dan kata sandi Anda.' : 'Sign in with your email and password.',
        });
        void navigate(login, { replace: true, viewTransition: true });
      } else if (result.status === 422) {
        if (result.fields.length) showFieldErrors(form, result.fields);
        else setError(id ? 'Periksa format data dan kata sandi.' : 'Check your details and password.');
      }
    } catch (error) {
      if (!cooldown.isActive() || cooldown.observe(error)) return;
      if (error instanceof ApiHttpError && error.status === 403) setError(authCopy[locale].forbidden);
      else if (error instanceof ApiHttpError && error.status === 419) setError(authCopy[locale].csrf);
      else if (error instanceof ApiHttpError && error.status === 404) {
        setError(id ? 'Pendaftaran akun tidak tersedia.' : 'Account registration is unavailable.');
      } else if (navigator.onLine === false) {
        setError(id ? 'Koneksi terputus. Sambungkan kembali, lalu coba lagi.' : 'You’re offline. Reconnect and try again.');
      } else setError(id ? 'Pendaftaran belum bisa diproses. Coba lagi nanti.' : 'Registration is temporarily unavailable. Try again later.');
    } finally {
      cooldown.finish();
      if (cooldown.isActive()) setBusy(false);
    }
  }

  return (
    <AuthLayout locale={locale} busy={busy} onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      if (language) setSearch((current) => {
        const params = new URLSearchParams(current);
        params.set('lang', lang);
        return params;
      }, { replace: true });
    }}>
      <AuthBackButton className="auth-back--top" disabled={busy} onClick={() => void navigate(login)}>{id ? 'Kembali ke masuk' : 'Back to sign in'}</AuthBackButton>
      <h1 className="ui-title" id="auth-title">{title}</h1>
      <p className="ui-muted">{id ? 'Buat akun untuk masuk dan meminta akses.' : 'Create an account to sign in and request access.'}</p>
      {error && <AuthNotice tone="destructive">{error}</AuthNotice>}
      <form className="ui-form" method="post" onSubmit={(event) => void submit(event)} aria-busy={busy}>
        <Field><FieldLabel htmlFor="registration-name">{id ? 'Nama lengkap' : 'Full name'}</FieldLabel>
          <input id="registration-name" className="ui-input" name="name" autoComplete="name" maxLength={255} readOnly={busy} required {...fieldProps('name')} />{fieldError('name')}</Field>
        <Field><FieldLabel htmlFor="registration-email">Email</FieldLabel>
          <input id="registration-email" className="ui-input" name="email" type="email" autoComplete="email" maxLength={254} readOnly={busy} required {...fieldProps('email')} />{fieldError('email')}</Field>
        <Field><FieldLabel htmlFor="registration-password">{id ? 'Kata sandi' : 'Password'}</FieldLabel>
          <PasswordInput id="registration-password" name="password" autoComplete="new-password" minLength={8} required locale={locale} readOnly={busy} {...fieldProps('password')} />{fieldError('password')}</Field>
        <Field><FieldLabel htmlFor="registration-password-confirmation">{id ? 'Konfirmasi kata sandi' : 'Confirm password'}</FieldLabel>
          <PasswordInput id="registration-password-confirmation" name="password_confirmation" autoComplete="new-password" required locale={locale} readOnly={busy} {...fieldProps('password_confirmation')} />{fieldError('password_confirmation')}</Field>
        <Button className="w-full" type="submit" disabled={busy || cooldown.coolingDown}>{busy ? (id ? 'Mendaftarkan…' : 'Creating account…') : title}</Button>
      </form>
    </AuthLayout>
  );
}

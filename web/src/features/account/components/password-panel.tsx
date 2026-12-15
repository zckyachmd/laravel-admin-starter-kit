import { ApiHttpError } from '@/lib/api/errors';
import { useId, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { changePassword, passwordError } from '../api/password-api';

const securityCopy = {
  en: {
    heading: 'Security',
    warning: 'Changing your password ends all existing sign-ins, including this one.',
    current: 'Current password',
    replacement: 'New password',
    confirmation: 'Confirm new password',
    submit: 'Change password',
    submitting: 'Changing password…',
    currentRequired: 'Enter your current password.',
    policy: 'Use a strong passphrase up to 72 UTF-8 bytes, with no NUL character.',
    unchanged: 'Choose a password different from your current password.',
    mismatch: 'The new passwords must match.',
    invalid: 'Check your current password and make sure your new password meets the requirements.',
    saveFailed: 'We couldn’t confirm that your password changed.',
  },
  id: {
    heading: 'Keamanan',
    warning: 'Mengubah kata sandi akan mengakhiri semua sesi masuk, termasuk sesi ini.',
    current: 'Kata sandi saat ini',
    replacement: 'Kata sandi baru',
    confirmation: 'Konfirmasi kata sandi baru',
    submit: 'Ubah kata sandi',
    submitting: 'Mengubah kata sandi…',
    currentRequired: 'Masukkan kata sandi saat ini.',
    policy: 'Gunakan frasa sandi yang kuat, maksimal 72 byte UTF-8 dan tanpa karakter NUL.',
    unchanged: 'Pilih kata sandi yang berbeda dari kata sandi saat ini.',
    mismatch: 'Kata sandi baru dan konfirmasinya harus sama.',
    invalid: 'Periksa kata sandi saat ini dan pastikan kata sandi baru memenuhi persyaratan.',
    saveFailed: 'Perubahan kata sandi tidak dapat dikonfirmasi.',
  },
};

export function PasswordPanel({ locale, passwordChanged, expireSession, controlsDisabled, changing, runSave }: {
  passwordChanged: () => void; changing: boolean;
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const security = securityCopy[locale];
  const securityTitleId = useId();
  const securityHintId = useId();
  const [rotationError, setRotationError] = useState<
    ReturnType<typeof passwordError> | ReturnType<typeof authError<'saveFailed'>>
  >();

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = {
      current_password: String(fields.get('current_password') ?? ''),
      password: String(fields.get('password') ?? ''),
      password_confirmation: String(fields.get('password_confirmation') ?? ''),
    };
    const invalid = passwordError(body);
    if (invalid) {
      setRotationError(invalid);
      return;
    }

    void runSave(async () => {
      setRotationError(undefined);
      form.reset();
      try {
        await changePassword(body);
        passwordChanged();
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) expireSession();
        else setRotationError(authError(error, 'saveFailed'));
      }
    });
  }

  return (
    <section className="portal-panel" aria-labelledby={securityTitleId}>
      <h2 id={securityTitleId}>{security.heading}</h2>
      <p id={securityHintId}>{security.warning} {security.policy}</p>
      <form className="portal-form" method="post" onSubmit={submitPassword}
        onChange={() => setRotationError(undefined)} aria-describedby={securityHintId} aria-busy={changing} noValidate>
        <label className="portal-field">
          <span>{security.current}</span>
          <input className="portal-input" type="password" name="current_password" autoComplete="current-password"
            disabled={controlsDisabled} required />
        </label>
        <label className="portal-field">
          <span>{security.replacement}</span>
          <input className="portal-input" type="password" name="password" autoComplete="new-password"
            disabled={controlsDisabled} required />
        </label>
        <label className="portal-field">
          <span>{security.confirmation}</span>
          <input className="portal-input" type="password" name="password_confirmation" autoComplete="new-password"
            disabled={controlsDisabled} required />
        </label>
        <button className="portal-button" type="submit" disabled={controlsDisabled}>
          {changing ? security.submitting : security.submit}
        </button>
      </form>
      {rotationError && <p className="portal-error" role="alert">{
        rotationError === 'csrf' || rotationError === 'forbidden' || rotationError === 'limited'
          ? authCopy[locale][rotationError]
          : security[rotationError]
      }</p>}
    </section>
  );
}

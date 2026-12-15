import { ApiHttpError } from '@/lib/api/errors';
import { useId, useState, type FormEvent } from 'react';
import { authError, type Identity } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { updateProfile } from '../api/profile-api';

const profileCopy = {
  en: {
    heading: 'Account',
    email: 'Email address',
    name: 'Display name',
    save: 'Save display name',
    saving: 'Saving…',
    saved: 'Display name saved.',
    invalid: 'Enter a display name between 1 and 255 characters.',
    saveFailed: 'We couldn’t confirm your display name was saved. Try again.',
  },
  id: {
    heading: 'Akun',
    email: 'Alamat email',
    name: 'Nama tampilan',
    save: 'Simpan nama tampilan',
    saving: 'Menyimpan…',
    saved: 'Nama tampilan tersimpan.',
    invalid: 'Masukkan nama tampilan antara 1 dan 255 karakter.',
    saveFailed: 'Penyimpanan nama tampilan tidak dapat dikonfirmasi. Coba lagi.',
  },
};

export function ProfilePanel({ identity, locale, updateIdentity, expireSession, controlsDisabled, saving, runSave }: {
  identity: Identity; updateIdentity: (identity: Identity) => void; saving: boolean;
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const profile = profileCopy[locale];
  const nameErrorId = useId();
  const [name, setName] = useState(identity.name);
  const [feedback, setFeedback] = useState<'saved' | 'invalid' | 'csrf' | 'forbidden' | 'limited' | 'saveFailed'>();
  const error = feedback === 'invalid' || feedback === 'saveFailed' ? profile[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled) return;
    if (!name.trim()) {
      setFeedback('invalid');
      return;
    }

    void runSave(async () => {
      setFeedback(undefined);
      try {
        const saved = await updateProfile(name.trim(), identity.id);
        updateIdentity(saved);
        setName(saved.name);
        setFeedback('saved');
      } catch (error) {
        if (error instanceof ApiHttpError && (error.status === 401 || error.status === 409)) expireSession();
        else setFeedback(authError(error, 'saveFailed'));
      }
    });
  }

  return (
    <div className="portal-panel">
      <h2>{profile.heading}</h2>
      <form className="portal-form" method="post" onSubmit={saveProfile} aria-busy={saving}>
        <label className="portal-field">
          <span>{profile.name}</span>
          <input className="portal-input" name="name" autoComplete="name" required maxLength={255}
            value={name} disabled={controlsDisabled} aria-invalid={feedback === 'invalid' || undefined}
            aria-describedby={feedback === 'invalid' ? nameErrorId : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setFeedback(undefined);
            }} />
        </label>
        <label className="portal-field">
          <span>{profile.email}</span>
          <input className="portal-input" type="email" value={identity.email} readOnly />
        </label>
        <button className="portal-button" type="submit" disabled={controlsDisabled}>
          {saving ? profile.saving : profile.save}
        </button>
      </form>
      {error && <p id={nameErrorId} className="portal-error" role="alert">{error}</p>}
      <p role="status">{feedback === 'saved' ? profile.saved : ''}</p>
    </div>
  );
}

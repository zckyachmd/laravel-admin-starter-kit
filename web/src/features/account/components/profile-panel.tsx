import { accountProfileCopy as profileCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useId, useState, type FormEvent } from 'react';
import { authError, type Identity } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { updateProfile } from '../api/profile-api';

export function ProfilePanel({ identity, locale, updateIdentity, expireSession, controlsDisabled, saving, runSave }: {
  identity: Identity; updateIdentity: (identity: Identity) => void; saving: boolean;
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const profile = profileCopy[locale];
  const nameErrorId = useId();
  const usernameId = useId();
  const usernameHelpId = useId();
  const [name, setName] = useState(identity.name);
  const [username, setUsername] = useState(identity.username ?? '');
  const [usernameEdited, setUsernameEdited] = useState(false);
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
        const saved = await updateProfile(name.trim(), identity.id, usernameEdited ? username.trim() || null : undefined);
        updateIdentity({ ...saved, username: saved.username });
        setName(saved.name);
        setUsername(saved.username ?? '');
        setUsernameEdited(false);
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
        <div className="portal-field">
          <label htmlFor={usernameId}>{profile.username}</label>
          <input className="portal-input" id={usernameId} name="username" autoComplete="username" autoCapitalize="none"
            spellCheck={false} maxLength={32} value={username} disabled={controlsDisabled}
            aria-describedby={usernameHelpId} onChange={(event) => {
              setUsername(event.target.value);
              setUsernameEdited(true);
              setFeedback(undefined);
            }} />
          <small id={usernameHelpId}>{profile.usernameHint}</small>
        </div>
        <button className="portal-button" type="submit" disabled={controlsDisabled}>
          {saving ? profile.saving : profile.save}
        </button>
      </form>
      {error && <p id={nameErrorId} className="portal-error" role="alert">{error}</p>}
      <p role="status">{feedback === 'saved' ? profile.saved : ''}</p>
    </div>
  );
}

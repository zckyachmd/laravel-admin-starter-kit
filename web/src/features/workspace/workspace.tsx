import { useId, useRef, useState, type FormEvent } from 'react';
import { IdentityError, type Identity } from '../auth/auth-api';
import { authCopy, authError } from '../auth/auth-copy';
import { changePassword, passwordError } from './password-api';
import { updateProfile } from './profile-api';

const copy = {
  id: { workspace: 'Ruang kerja', dashboard: 'Dasbor', signOut: 'Keluar', signingOut: 'Sedang keluar…', welcome: 'Selamat datang', description: 'Kelola aplikasi dari ruang kerja admin.', session: 'Sesi aktif', sessionText: 'Anda masuk sebagai administrator.', account: 'Akun', email: 'Alamat email' },
  en: { workspace: 'Workspace', dashboard: 'Dashboard', signOut: 'Sign out', signingOut: 'Signing out…', welcome: 'Welcome', description: 'Manage your application from the administration workspace.', session: 'Active session', sessionText: 'You are signed in as an administrator.', account: 'Account', email: 'Email address' },
};

const profileCopy = {
  en: {
    name: 'Display name',
    save: 'Save display name',
    saving: 'Saving…',
    saved: 'Display name saved.',
    invalid: 'Enter a display name between 1 and 255 characters.',
    saveFailed: 'We couldn’t confirm your display name was saved. Try again.',
  },
  id: {
    name: 'Nama tampilan',
    save: 'Simpan nama tampilan',
    saving: 'Menyimpan…',
    saved: 'Nama tampilan tersimpan.',
    invalid: 'Masukkan nama tampilan antara 1 dan 255 karakter.',
    saveFailed: 'Penyimpanan nama tampilan tidak dapat dikonfirmasi. Coba lagi.',
  },
};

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
    policy: 'Use at least 16 characters and at most 72 UTF-8 bytes, with no NUL character.',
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
    policy: 'Gunakan minimal 16 karakter dan maksimal 72 byte UTF-8, tanpa karakter NUL.',
    unchanged: 'Pilih kata sandi yang berbeda dari kata sandi saat ini.',
    mismatch: 'Kata sandi baru dan konfirmasinya harus sama.',
    invalid: 'Periksa kata sandi saat ini dan pastikan kata sandi baru memenuhi persyaratan.',
    saveFailed: 'Perubahan kata sandi tidak dapat dikonfirmasi.',
  },
};

export function Workspace({ identity, signOut, updateIdentity, expireSession, passwordChanged, busy, locale, notice }: {
  identity: Identity; signOut: () => void; updateIdentity: (identity: Identity) => void;
  expireSession: () => void; passwordChanged: () => void; busy: boolean; locale: keyof typeof copy; notice?: string;
}) {
  const t = copy[locale];
  const profile = profileCopy[locale];
  const security = securityCopy[locale];
  const securityTitleId = useId();
  const securityHintId = useId();
  const [rotationError, setRotationError] = useState<
    ReturnType<typeof passwordError> | ReturnType<typeof authError<'saveFailed'>>
  >();
  const [changing, setChanging] = useState(false);
  const nameErrorId = useId();
  const [name, setName] = useState(identity.name);
  const [feedback, setFeedback] = useState<'saved' | 'invalid' | 'csrf' | 'forbidden' | 'limited' | 'saveFailed'>();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const error = feedback === 'invalid' || feedback === 'saveFailed' ? profile[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending.current) return;
    if (!name.trim()) {
      setFeedback('invalid');
      return;
    }

    pending.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      const saved = await updateProfile(name.trim());
      updateIdentity(saved);
      setName(saved.name);
      setFeedback('saved');
    } catch (error) {
      if (error instanceof IdentityError && error.status === 401) expireSession();
      else setFeedback(authError(error, 'saveFailed'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = {
      current_password: String(fields.get('current_password') ?? ''),
      password: String(fields.get('password') ?? ''),
      password_confirmation: String(fields.get('password_confirmation') ?? ''),
    };
    const invalid = passwordError(body);
    setRotationError(invalid);
    if (invalid) return;

    form.reset();
    pending.current = true;
    setChanging(true);
    try {
      await changePassword(body);
      passwordChanged();
    } catch (error) {
      if (error instanceof IdentityError && error.status === 401) expireSession();
      else setRotationError(authError(error, 'saveFailed'));
    } finally {
      pending.current = false;
      setChanging(false);
    }
  }

  const controlsDisabled = busy || saving || changing;

  return (
    <div className="admin-workspace" lang={locale}>
      <aside className="admin-sidebar">
        <div className="admin-brand"><span aria-hidden="true" className="admin-mark">A</span><span>Laravel Admin</span></div>
        <nav aria-label={t.workspace}>
          <p className="admin-nav-heading">{t.workspace}</p>
          <a href={locale === 'id' ? '/dashboard?lang=id' : '/dashboard'} aria-current="page" className="admin-nav-item">
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
            {t.dashboard}
          </a>
        </nav>
        <div className="admin-sidebar-account"><span className="admin-avatar" aria-hidden="true">{identity.name.slice(0, 1).toUpperCase()}</span><div><strong>{identity.name}</strong><p>{identity.email}</p></div></div>
      </aside>
      <div className="admin-workspace-body">
        <header className="admin-topbar"><span><span className="admin-breadcrumb">{t.workspace} / </span>{t.dashboard}</span><button className="admin-secondary" type="button" disabled={controlsDisabled} onClick={() => { if (!pending.current) signOut(); }}>{busy ? t.signingOut : t.signOut}</button></header>
        <main className="admin-content">
          <h1 className="admin-title">{t.welcome}, {identity.name}</h1>
          <p className="admin-muted">{t.description}</p>
          {notice && <p className="admin-error" role="alert">{notice}</p>}
          <section className="admin-panels" aria-label={t.workspace}>
            <div className="admin-panel"><h2>{t.session}</h2><p>{t.sessionText}</p></div>
            <div className="admin-panel">
              <h2>{t.account}</h2>
              <form className="admin-form" method="post" onSubmit={saveProfile} aria-busy={saving}>
                <label className="admin-field">
                  <span>{profile.name}</span>
                  <input className="admin-input" name="name" autoComplete="name" required maxLength={255}
                    value={name} disabled={controlsDisabled} aria-invalid={feedback === 'invalid' || undefined}
                    aria-describedby={feedback === 'invalid' ? nameErrorId : undefined}
                    onChange={(event) => {
                      setName(event.target.value);
                      setFeedback(undefined);
                    }} />
                </label>
                <label className="admin-field">
                  <span>{t.email}</span>
                  <input className="admin-input" type="email" value={identity.email} readOnly />
                </label>
                <button className="admin-button" type="submit" disabled={controlsDisabled}>
                  {saving ? profile.saving : profile.save}
                </button>
              </form>
              {error && <p id={nameErrorId} className="admin-error" role="alert">{error}</p>}
              <p role="status">{feedback === 'saved' ? profile.saved : ''}</p>
            </div>
            <section className="admin-panel" aria-labelledby={securityTitleId}>
              <h2 id={securityTitleId}>{security.heading}</h2>
              <p id={securityHintId}>{security.warning} {security.policy}</p>
              <form className="admin-form" method="post" onSubmit={submitPassword}
                onChange={() => setRotationError(undefined)} aria-describedby={securityHintId} aria-busy={changing} noValidate>
                <label className="admin-field">
                  <span>{security.current}</span>
                  <input className="admin-input" type="password" name="current_password" autoComplete="current-password"
                    disabled={controlsDisabled} required />
                </label>
                <label className="admin-field">
                  <span>{security.replacement}</span>
                  <input className="admin-input" type="password" name="password" autoComplete="new-password"
                    disabled={controlsDisabled} required />
                </label>
                <label className="admin-field">
                  <span>{security.confirmation}</span>
                  <input className="admin-input" type="password" name="password_confirmation" autoComplete="new-password"
                    disabled={controlsDisabled} required />
                </label>
                <button className="admin-button" type="submit" disabled={controlsDisabled}>
                  {changing ? security.submitting : security.submit}
                </button>
              </form>
              {rotationError && <p className="admin-error" role="alert">{
                rotationError === 'csrf' || rotationError === 'forbidden' || rotationError === 'limited'
                  ? authCopy[locale][rotationError]
                  : security[rotationError]
              }</p>}
            </section>
          </section>
          <footer className="admin-footer">Laravel Admin Starter Kit</footer>
        </main>
      </div>
    </div>
  );
}

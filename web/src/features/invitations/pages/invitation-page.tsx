import { PasswordInput } from '@/components/password-input';
import { ApiHttpError } from '@/lib/api/errors';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { workspacePaths } from '../../../app/portal-paths';
import { acceptInvitation, InvitationAcceptanceError } from '../api/invitation-api';
import { invitationCopy } from '@/locales/invitations';

type Notice = 'invalid' | 'mismatch' | 'cap' | 'rejectedPassword' | 'acceptFailed' | 'csrf' | 'limited';

export function InvitationPage({ locale, token, clearToken, onChangeLocale }: {
  locale: Locale; token?: string; clearToken: () => void; onChangeLocale?: (locale: Locale) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const active = useRef<AbortController | undefined>(undefined);
  const nextLocale = alternativeLocale(locale);
  const t = invitationCopy[locale];
  const auth = authCopy[locale];
  const link = workspacePaths.login + `?lang=${locale}`;

  useLayoutEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || active.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    const password_confirmation = String(fields.get('password_confirmation') ?? '');
    if (password !== password_confirmation) { setNotice('mismatch'); return; }
    if (new TextEncoder().encode(password).length > 72 || password.includes('\0')) { setNotice('cap'); return; }
    form.reset();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice(undefined);

    try {
      await acceptInvitation(token, { password, password_confirmation }, controller.signal);
      if (controller.signal.aborted) return;
      clearToken();
      setComplete(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      const field = error instanceof InvitationAcceptanceError ? error.field : undefined;
      if (status === 401 || status === 404 || status === 409 || status === 410 || field === 'token') {
        clearToken();
        setUnavailable(true);
        setNotice('invalid');
      } else {
        setNotice(status === 422 && field === 'password' ? 'rejectedPassword' : status === 419 ? 'csrf'
          : status === 429 ? 'limited' : 'acceptFailed');
      }
    } finally {
      active.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const message = notice === 'csrf' || notice === 'limited' ? auth[notice] : notice ? t[notice] : undefined;
  return (
    <div className="portal-auth" lang={locale}>
      <header className="portal-auth-header">
        <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
        {onChangeLocale && <button type="button" className="portal-secondary portal-auth-language" disabled={busy}
          aria-label={localeNames[nextLocale]}
          onClick={() => onChangeLocale(nextLocale)}>{nextLocale.toUpperCase()}</button>}
      </header>
      <main className="portal-auth-content">
        <section className="portal-panel mx-auto w-full max-w-xl" aria-labelledby="portal-invitation-title">
          <h1 id="portal-invitation-title" className="portal-title">{t.title}</h1>
          {complete ? <p role="status">{t.complete}</p> : !token && !unavailable
            ? <p className="portal-error" role="alert">{t.missing}</p> : !unavailable && <>
              <p>{t.description}</p>
              <form method="post" className="portal-form" onSubmit={submit} aria-busy={busy}>
                <div className="portal-field">
                  <label htmlFor="invitation-password">{t.password}</label>
                  <PasswordInput id="invitation-password" locale={locale} name="password" autoComplete="new-password"
                    aria-describedby="portal-invitation-password-help" required disabled={busy} />
                </div>
                <p id="portal-invitation-password-help" className="portal-muted">{t.passwordHelp}</p>
                <div className="portal-field">
                  <label htmlFor="invitation-password-confirmation">{t.confirmation}</label>
                  <PasswordInput id="invitation-password-confirmation" locale={locale} name="password_confirmation" autoComplete="new-password"
                    required disabled={busy} />
                </div>
                <button className="portal-button" type="submit" disabled={busy}>{busy ? t.submitting : t.submit}</button>
              </form>
            </>}
          {message && <p className="portal-error" role="alert">{message}</p>}
          <Link viewTransition className="portal-secondary mt-4 inline-flex items-center" to={link}
            onClick={clearToken}>{auth.signIn}</Link>
        </section>
      </main>
    </div>
  );
}

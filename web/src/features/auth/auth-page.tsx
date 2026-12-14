import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { readSession, signIn, signOut, type Identity } from './auth-api';
import { authCopy, authError, type AuthLocale } from './auth-copy';

type SignedOutNotice = 'expired' | 'passwordChanged';
type Notice = ReturnType<typeof authError<'checkFailed' | 'signInFailed' | 'signOutFailed'>> | SignedOutNotice;
type Session =
  | { status: 'checking' }
  | { status: 'unavailable'; notice: Notice }
  | { status: 'signed-out'; notice?: Notice }
  | { status: 'signed-in'; identity: Identity; notice?: Notice };

const inputClass = 'admin-input';
const buttonClass = 'admin-button';

type Workspace = {
  identity: Identity;
  signOut: () => Promise<void>;
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
  passwordChanged: () => void;
  busy: boolean;
  notice?: string;
};

export function AuthPage({ locale = 'en', renderWorkspace, signedOutView, signedOutNotice }: {
  locale?: AuthLocale; renderWorkspace?: (state: Workspace) => ReactNode; signedOutView?: (notice?: SignedOutNotice) => ReactNode; signedOutNotice?: SignedOutNotice;
}) {
  const copy = authCopy[locale];
  const emailId = useId();
  const passwordId = useId();
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    readSession(controller.signal).then((identity) => {
      if (controller.signal.aborted) return;
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: signedOutNotice });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setSession({ status: 'unavailable', notice: authError(error, 'checkFailed') });
      }
    });
    return () => controller.abort();
  }, [attempt, signedOutNotice]);

  async function submitSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '');
    const password = String(fields.get('password') ?? '');
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const identity = await signIn({ email, password });
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'expired' });
    } catch (error) {
      setSession({ status: 'signed-out', notice: authError(error, 'signInFailed') });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitSignOut(identity: Identity) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-in', identity });
    try {
      await signOut();
      setSession({ status: 'signed-out' });
    } catch (error) {
      setSession({ status: 'signed-in', identity, notice: authError(error, 'signOutFailed') });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' ? session.notice : undefined,
  );

  if (renderWorkspace && session.status === 'signed-in') {
    return renderWorkspace({
      identity: session.identity,
      signOut: () => submitSignOut(session.identity),
      updateIdentity: (identity) => setSession((current) => current.status === 'signed-in'
        ? { status: 'signed-in', identity }
        : current),
      expireSession: () => setSession({ status: 'signed-out', notice: 'expired' }),
      passwordChanged: () => setSession({ status: 'signed-out', notice: 'passwordChanged' }),
      busy,
      notice: session.notice ? copy[session.notice] : undefined,
    });
  }

  return (
    <main className="admin-auth" lang={locale}>
      <div className="admin-brand"><span aria-hidden="true" className="admin-mark">A</span> Laravel Admin Starter Kit</div>
      <div className="admin-auth-card">
      <h1 className="admin-title">{session.status === 'signed-out' ? copy.signIn : copy.session}</h1>
      {session.status === 'signed-out' && <p className="admin-muted">{copy.description}</p>}
      {'notice' in session && session.notice && (session.notice === 'passwordChanged'
        ? <p role="status">{copy.passwordChanged}</p>
        : <p className="admin-error" role="alert">{copy[session.notice]}</p>)}
      {session.status === 'checking' && <p role="status">{copy.checking}</p>}
      {session.status === 'unavailable' && (
        <button className={buttonClass} type="button" onClick={() => {
          setSession({ status: 'checking' });
          setAttempt((value) => value + 1);
        }}>{copy.retry}</button>
      )}
      {session.status === 'signed-out' && (
        <form method="post" className="admin-form" onSubmit={submitSignIn} aria-busy={busy}>
          <label className="admin-field" htmlFor={emailId}>
            <span>{copy.email}</span>
            <input className={inputClass} id={emailId} name="email" type="email" autoComplete="username" required disabled={busy} />
          </label>
          <label className="admin-field" htmlFor={passwordId}>
            <span>{copy.password}</span>
            <input className={inputClass} id={passwordId} name="password" type="password" autoComplete="current-password" required disabled={busy} />
          </label>
          <button className={buttonClass + ' w-full'} type="submit" disabled={busy}>{busy ? copy.signingIn : copy.signIn}</button>
        </form>
      )}
      {session.status === 'signed-in' && (
        <>
          <div className="wrap-anywhere">
            <p className="font-semibold">{session.identity.name}</p>
            <p>{session.identity.email}</p>
          </div>
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void submitSignOut(session.identity)}>
            {busy ? copy.signingOut : copy.signOut}
          </button>
        </>
      )}
      </div>
    </main>
  );
}

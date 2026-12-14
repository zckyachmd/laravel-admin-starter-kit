import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { readSession, signIn, signOut, type Identity } from './auth-api';
import { authCopy, authError, type AuthLocale } from './auth-copy';

type Notice = ReturnType<typeof authError> | 'expired';
type Session =
  | { status: 'checking' }
  | { status: 'unavailable'; notice: Notice }
  | { status: 'signed-out'; notice?: Notice }
  | { status: 'signed-in'; identity: Identity; notice?: Notice };

const inputClass = 'block w-full rounded border border-zinc-500 px-3 py-2';
const buttonClass = 'rounded bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-60';

export function AuthPage({ locale = 'en' }: { locale?: AuthLocale }) {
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
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out' });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setSession({ status: 'unavailable', notice: authError(error, 'checkFailed') });
      }
    });
    return () => controller.abort();
  }, [attempt]);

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

  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-16" lang={locale}>
      <h1 className="text-3xl font-bold">{session.status === 'signed-out' ? copy.signIn : copy.session}</h1>
      {'notice' in session && session.notice && <p role="alert">{copy[session.notice]}</p>}
      {session.status === 'checking' && <p role="status">{copy.checking}</p>}
      {session.status === 'unavailable' && (
        <button className={buttonClass} type="button" onClick={() => {
          setSession({ status: 'checking' });
          setAttempt((value) => value + 1);
        }}>{copy.retry}</button>
      )}
      {session.status === 'signed-out' && (
        <form method="post" className="space-y-4" onSubmit={submitSignIn} aria-busy={busy}>
          <label className="block space-y-1" htmlFor={emailId}>
            <span>{copy.email}</span>
            <input className={inputClass} id={emailId} name="email" type="email" autoComplete="username" required disabled={busy} />
          </label>
          <label className="block space-y-1" htmlFor={passwordId}>
            <span>{copy.password}</span>
            <input className={inputClass} id={passwordId} name="password" type="password" autoComplete="current-password" required disabled={busy} />
          </label>
          <button className={buttonClass} type="submit" disabled={busy}>{busy ? copy.signingIn : copy.signIn}</button>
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
    </main>
  );
}

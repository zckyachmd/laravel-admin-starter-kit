import type { Preferences } from '@/features/account/api/preferences-api';
import { useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { authError, completeAuthenticator, PortalAccessDenied, readSessionDetails, redeemRecoveryCode, signIn, signOut, type Identity } from '../api/auth-api';
import { showPasskeySignIn, signInWithPasskey, type PasskeySignInPhase } from '../api/passkey-sign-in-api';

export type SignedOutNotice = 'expired' | 'passwordChanged' | 'authenticatorEnabled';
type Notice = ReturnType<typeof authError<'checkFailed' | 'signInFailed' | 'signOutFailed' | 'authenticatorFailed'>> | SignedOutNotice | 'recoveryCodeInvalid' | 'authenticatorInvalid' | 'authenticatorEnded' | 'authenticatorFailed' | 'passkeySignInFailed' | 'passkeyUnavailable' | 'passkeyConnection';
type Session =
  | { status: 'checking' }
  | { status: 'offline' }
  | { status: 'unavailable'; notice: Notice }
  | { status: 'access-denied'; notice: Notice }
  | { status: 'authenticator'; recoveryAvailable: boolean; notice?: Notice }
  | { status: 'signed-out'; notice?: Notice }
  | { status: 'signed-in'; identity: Identity; initialPreferences?: Preferences; notice?: Notice };

export function useAuthSession(signedOutNotice?: SignedOutNotice, recheckPath?: string, includeInitialPreferences = false) {
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [passkeyPhase, setPasskeyPhase] = useState<PasskeySignInPhase>();
  const pending = useRef(false);

  useEffect(() => {
    let controller: AbortController | undefined;
    let disposed = false;
    let checkOnReconnect = false;

    function markOffline() {
      checkOnReconnect = true;
      setSession((current) => current.status === 'checking' || current.status === 'unavailable' ? { status: 'offline' } : current);
    }

    function checkSession(resumed = false) {
      if (disposed || controller || pending.current || (resumed && document.visibilityState !== 'visible')) return;
      if (navigator.onLine === false) { markOffline(); return; }
      checkOnReconnect = false;
      const request = new AbortController();
      controller = request;
      readSessionDetails(request.signal, includeInitialPreferences && !resumed).then((result) => {
        if (request.signal.aborted || pending.current) return;
        const identity = result?.data;
        setSession((current) => {
          if (resumed && (current.status === 'authenticator' || (!identity && current.status === 'signed-out'))) return current;
          return identity ? {
            status: 'signed-in', identity, initialPreferences: result.meta?.account_preferences,
          } : {
            status: 'signed-out', notice: resumed && current.status === 'signed-in' ? 'expired' : signedOutNotice,
          };
        });
      }).catch((error: unknown) => {
        if (request.signal.aborted || pending.current) return;
        if (navigator.onLine === false && !(error instanceof ApiHttpError)) { markOffline(); return; }
        const notice = authError(error, 'checkFailed');
        setSession(error instanceof PortalAccessDenied ? { status: 'access-denied', notice } : { status: 'unavailable', notice });
      }).finally(() => {
        if (controller === request) controller = undefined;
      });
    }

    const resume = () => checkSession(true);
    queueMicrotask(checkSession);
    function reconnect() {
      if (checkOnReconnect) checkSession();
    }
    window.addEventListener('offline', markOffline);
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true;
      controller?.abort();
      window.removeEventListener('offline', markOffline);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [attempt, signedOutNotice, recheckPath, includeInitialPreferences]);

  async function submitSignIn(identifier: string, password: string, remember = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const loginOptions = remember ? { password, remember } : { password };
      const identity = await signIn(identifier.includes('@')
        ? { email: identifier.trim(), ...loginOptions }
        : { username: identifier.trim(), ...loginOptions });
      setSession(identity === 'authenticator-required' || identity === 'recovery-available'
        ? { status: 'authenticator', recoveryAvailable: identity === 'recovery-available' }
        : identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'expired' });
    } catch (error) {
      const notice = authError(error, 'signInFailed');
      setSession(error instanceof PortalAccessDenied ? { status: 'access-denied', notice } : { status: 'signed-out', notice });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitPasskey() {
    if (pending.current || session.status !== 'signed-out' || !showPasskeySignIn()) return;
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const identity = await signInWithPasskey(setPasskeyPhase);
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'passkeySignInFailed' });
    } catch (error) {
      if (error instanceof PortalAccessDenied) {
        setSession({ status: 'access-denied', notice: 'forbidden' });
      } else {
        const unsupported = error instanceof DOMException && (error.name === 'NotSupportedError' || error.name === 'SecurityError');
        const unavailable = unsupported || (error instanceof ApiHttpError && error.status === 404);
        setSession({ status: 'signed-out', notice: unavailable ? 'passkeyUnavailable'
          : error instanceof TypeError ? 'passkeyConnection' : 'passkeySignInFailed' });
      }
    } finally {
      setPasskeyPhase(undefined);
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitAuthenticator(code: string, usingRecovery: boolean) {
    if (pending.current || session.status !== 'authenticator') return;
    const recoveryAvailable = session.recoveryAvailable;
    pending.current = true;
    setBusy(true);
    setSession({ status: 'authenticator', recoveryAvailable });
    try {
      const identity = await (usingRecovery ? redeemRecoveryCode(code) : completeAuthenticator(code));
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'authenticatorEnded' });
    } catch (error) {
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (error instanceof PortalAccessDenied) {
        setSession({ status: 'access-denied', notice: 'forbidden' });
      } else if (status === 401 || status === 404) {
        setSession({ status: 'signed-out', notice: 'authenticatorEnded' });
      } else {
        setSession({
          status: 'authenticator',
          recoveryAvailable,
          notice: status === 422 ? (usingRecovery ? 'recoveryCodeInvalid' : 'authenticatorInvalid') : authError(error, 'authenticatorFailed'),
        });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitSignOut(identity?: Identity) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    if (identity) setSession({ status: 'signed-in', identity });
    try {
      await signOut();
      setSession({ status: 'signed-out' });
    } catch (error) {
      const notice = authError(error, 'signOutFailed');
      setSession(identity ? { status: 'signed-in', identity, notice } : { status: 'access-denied', notice });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const workspace = session.status === 'signed-in' ? {
    identity: session.identity,
    initialPreferences: session.initialPreferences,
    signOut: () => submitSignOut(session.identity),
    updateIdentity: (identity: Identity) => setSession((current) => current.status === 'signed-in' && current.identity.id === identity.id
      ? { ...current, identity: { ...current.identity, ...identity } }
      : current),
    expireSession: () => setSession({ status: 'signed-out', notice: 'expired' }),
    passwordChanged: () => setSession({ status: 'signed-out', notice: 'passwordChanged' }),
    authenticatorEnabled: () => setSession({ status: 'signed-out', notice: 'authenticatorEnabled' }),
    busy,
    notice: session.notice,
  } as const : undefined;

  return {
    session, workspace, busy, passkeyPhase,
    isPending: () => pending.current,
    submitSignIn, submitPasskey, submitAuthenticator, submitSignOut,
    retry: () => {
      setSession({ status: 'checking' });
      setAttempt((value) => value + 1);
    },
    clearAuthenticatorNotice: () => setSession((current) =>
      current.status === 'authenticator' ? { status: 'authenticator', recoveryAvailable: current.recoveryAvailable } : current),
    leaveAuthenticator: () => setSession({ status: 'signed-out' }),
  };
}

import { useAuthCooldown } from './use-auth-cooldown';
import type { Preferences } from '@/features/account/api/preferences-api';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canRetryConnection, connectionRetryDelay, connectionRetryDelays, retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError } from '@/lib/api/errors';
import { authError, cancelAuthenticator, completeAuthenticator, PortalAccessDenied, readAuthSessionState, readSessionDetails, redeemRecoveryCode, signIn, signOut, type Identity, type IdentityPatch } from '../api/auth-api';
import { showPasskeySignIn, signInWithPasskey, type PasskeySignInPhase } from '../api/passkey-sign-in-api';

const logoutSignalKey = 'portal.auth.logout';

export type SignedOutNotice = 'expired' | 'passwordChanged' | 'authenticatorEnabled';
type Notice = ReturnType<typeof authError<'checkFailed' | 'signInFailed' | 'signOutFailed' | 'authenticatorFailed' | 'authenticatorCancelFailed'>> | SignedOutNotice | 'recoveryCodeInvalid' | 'authenticatorInvalid' | 'authenticatorEnded' | 'authenticatorFailed' | 'passkeySignInFailed' | 'passkeyUnavailable' | 'passkeyConnection' | 'sessionAlreadyActive';
type Session =
  | { status: 'checking' }
  | { status: 'offline' }
  | { status: 'unavailable'; notice: Notice }
  | { status: 'access-denied'; notice: Notice; accountId?: number }
  | { status: 'authenticator'; recoveryAvailable: boolean; notice?: Notice }
  | { status: 'signed-out'; notice?: Notice }
  | { status: 'signed-in'; identity: Identity; initialPreferences?: Preferences; notice?: Notice; interactiveSignIn?: true };

export function useAuthSession(signedOutNotice?: SignedOutNotice, recheckPath?: string, includeInitialPreferences = false) {
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [checkedOffline, setCheckedOffline] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [sessionPaused, setSessionPaused] = useState(() => navigator.onLine === false);
  const retry = useRef<() => void>(() => {});
  const abortSessionRead = useRef<() => void>(() => {});
  const identityRevision = useRef(0);
  const expireSession = useCallback(() => {
    identityRevision.current += 1;
    abortSessionRead.current();
    setSession({ status: 'signed-out', notice: 'expired' });
  }, []);
  const recheckSession = useCallback(() => retry.current(), []);
  const sessionStatus = useRef<Session['status']>('checking');
  useLayoutEffect(() => { sessionStatus.current = session.status; }, [session.status]);
  const [busy, setBusy] = useState(false);
  const [passkeyPhase, setPasskeyPhase] = useState<PasskeySignInPhase>();
  const pending = useRef(false);
  const cooldown = useAuthCooldown();
  const observeRateLimit = cooldown.observe;

  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    let checkOnReconnect = false;
    let notBefore = 0;

    function markOffline() {
      checkOnReconnect = true;
      controller?.abort();
      controller = undefined;
      clearTimeout(timer);
      setRechecking(false);
      setSessionPaused(true);
      setCheckedOffline(false);
      setSession((current) => current.status === 'checking' || current.status === 'unavailable' ? { status: 'offline' } : current);
    }

    function checkSession(resumed = false, attempt = 0, logoutVerification = false) {
      if (disposed || controller || pending.current || Date.now() < notBefore || (resumed && document.visibilityState === 'hidden')) return;
      if (navigator.onLine === false) { markOffline(); return; }
      clearTimeout(timer);
      checkOnReconnect = false;
      const request = new AbortController();
      const revision = identityRevision.current;
      controller = request;
      let retryDelay: number | undefined;
      setRechecking(true);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
      readAuthSessionState(signal, includeInitialPreferences && !resumed).then((result) => {
        if (request.signal.aborted || pending.current || identityRevision.current !== revision) return;
        const identity = result && 'data' in result ? result.data : undefined;
        setCheckedOffline(false);
        setSessionPaused(false);
        setSession((current) => {
          if (identityRevision.current !== revision) return current;
          if (result && 'twoFactor' in result) {
            return current.status === 'authenticator' && current.recoveryAvailable === result.recoveryAvailable
              ? current : { status: 'authenticator', recoveryAvailable: result.recoveryAvailable };
          }
          if (resumed && (current.status === 'authenticator' || (!identity && current.status === 'signed-out'))) return current;
          return identity ? {
            status: 'signed-in', identity,
            initialPreferences: (result && 'meta' in result ? result.meta?.account_preferences : undefined) ?? (current.status === 'signed-in' && current.identity.id === identity.id ? current.initialPreferences : undefined),
          } : {
            status: 'signed-out', notice: current.status === 'signed-in' ? 'expired' : signedOutNotice,
          };
        });
      }).catch((error: unknown) => {
        if (request.signal.aborted || pending.current || identityRevision.current !== revision) return;
        if (navigator.onLine === false && !(error instanceof ApiHttpError)) { markOffline(); return; }
        const limited = observeRateLimit(error);
        const notice = limited ? 'checkFailed' : authError(error, 'checkFailed');
        notBefore = retryAfterTime(error);
        setSession((current) => {
          if (error instanceof PortalAccessDenied) return { status: 'access-denied', notice, accountId: error.accountId };
          if (current.status === 'signed-in' || current.status === 'authenticator' || (resumed && current.status === 'signed-out')) return current;
          return { status: 'unavailable', notice };
        });
        if (sessionStatus.current === 'signed-in') setSessionPaused(true);
        if (logoutVerification && limited && notBefore > Date.now()) retryDelay = 0;
        else if (!limited && canRetryConnection(error)) retryDelay = connectionRetryDelays[attempt];
      }).finally(() => {
        if (controller !== request || disposed) return;
        controller = undefined;
        setRechecking(false);
        if (retryDelay !== undefined) {
          timer = setTimeout(() => checkSession(false, attempt + 1), connectionRetryDelay(retryDelay, notBefore));
        }
      });
    }

    abortSessionRead.current = () => {
      controller?.abort();
      controller = undefined;
      clearTimeout(timer);
      setRechecking(false);
    };
    retry.current = () => {
      if (navigator.onLine === false) { setCheckedOffline(true); return; }
      checkSession();
    };
    const resume = () => {
      if (sessionStatus.current === 'signed-in' || sessionStatus.current === 'signed-out') checkSession(true);
    };
    function revalidateAfterLogout(event: StorageEvent) {
      if (event.key !== logoutSignalKey || !event.newValue || pending.current
        || !['signed-in', 'access-denied', 'checking'].includes(sessionStatus.current)) return;
      // The shared signal is a hint, not session state. Discard a possibly stale read and verify the current cookie.
      abortSessionRead.current();
      if (Date.now() < notBefore) {
        timer = setTimeout(() => checkSession(false, 0, true), connectionRetryDelay(0, notBefore));
      } else {
        checkSession(false, 0, true);
      }
    }
    queueMicrotask(() => checkSession());
    function reconnect() {
      if (checkOnReconnect) checkSession();
    }
    window.addEventListener('storage', revalidateAfterLogout);
    window.addEventListener('offline', markOffline);
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true;
      controller?.abort();
      clearTimeout(timer);
      window.removeEventListener('storage', revalidateAfterLogout);
      window.removeEventListener('offline', markOffline);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [signedOutNotice, recheckPath, includeInitialPreferences, observeRateLimit]);

  async function submitSignIn(identifier: string, password: string, remember = false) {
    if (cooldown.isBlocked() || pending.current) return;
    pending.current = true;
    abortSessionRead.current();
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const loginOptions = remember ? { password, remember } : { password };
      const identity = await signIn(identifier.includes('@')
        ? { email: identifier.trim(), ...loginOptions }
        : { username: identifier.trim(), ...loginOptions });
      if (!cooldown.isActive()) return;
      setSession(identity === 'session-already-active' ? { status: 'signed-out', notice: 'sessionAlreadyActive' }
        : identity === 'authenticator-required' || identity === 'recovery-available'
        ? { status: 'authenticator', recoveryAvailable: identity === 'recovery-available' }
        : identity ? { status: 'signed-in', identity, interactiveSignIn: true } : { status: 'signed-out', notice: 'expired' });
    } catch (error) {
      if (!cooldown.isActive() || observeRateLimit(error)) return;
      const notice = authError(error, 'signInFailed');
      setSession(error instanceof PortalAccessDenied ? { status: 'access-denied', notice, accountId: error.accountId } : { status: 'signed-out', notice });
    } finally {
      pending.current = false;
      if (cooldown.isActive()) setBusy(false);
    }
  }

  async function submitPasskey() {
    if (cooldown.isBlocked() || pending.current || session.status !== 'signed-out' || !showPasskeySignIn()) return;
    pending.current = true;
    abortSessionRead.current();
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const identity = await signInWithPasskey((phase) => { if (cooldown.isActive()) setPasskeyPhase(phase); });
      if (!cooldown.isActive()) return;
      setSession(identity ? { status: 'signed-in', identity, interactiveSignIn: true } : { status: 'signed-out', notice: 'passkeySignInFailed' });
    } catch (error) {
      if (!cooldown.isActive() || observeRateLimit(error)) return;
      if (error instanceof PortalAccessDenied) {
        setSession({ status: 'access-denied', notice: 'forbidden', accountId: error.accountId });
      } else {
        const unsupported = error instanceof DOMException && (error.name === 'NotSupportedError' || error.name === 'SecurityError');
        const unavailable = unsupported || (error instanceof ApiHttpError && error.status === 404);
        setSession({ status: 'signed-out', notice: unavailable ? 'passkeyUnavailable'
          : error instanceof TypeError ? 'passkeyConnection' : 'passkeySignInFailed' });
      }
    } finally {
      pending.current = false;
      if (cooldown.isActive()) {
        setPasskeyPhase(undefined);
        setBusy(false);
      }
    }
  }

  async function submitAuthenticator(code: string, usingRecovery: boolean) {
    if (cooldown.isBlocked() || pending.current || session.status !== 'authenticator') return;
    const recoveryAvailable = session.recoveryAvailable;
    pending.current = true;
    abortSessionRead.current();
    setBusy(true);
    setSession({ status: 'authenticator', recoveryAvailable });
    try {
      const identity = await (usingRecovery ? redeemRecoveryCode(code) : completeAuthenticator(code));
      if (!cooldown.isActive()) return;
      setSession(identity ? { status: 'signed-in', identity, interactiveSignIn: true } : { status: 'signed-out', notice: 'authenticatorEnded' });
    } catch (error) {
      if (!cooldown.isActive() || observeRateLimit(error)) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (error instanceof PortalAccessDenied) {
        setSession({ status: 'access-denied', notice: 'forbidden', accountId: error.accountId });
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
      if (cooldown.isActive()) setBusy(false);
    }
  }

  async function leaveAuthenticator() {
    if (pending.current || session.status !== 'authenticator') return;
    pending.current = true;
    abortSessionRead.current();
    setBusy(true);
    try {
      await cancelAuthenticator();
      if (!cooldown.isActive()) return;
      setSession({ status: 'signed-out' });
    } catch (error) {
      if (!cooldown.isActive() || observeRateLimit(error)) return;
      setSession({ ...session, notice: authError(error, 'authenticatorCancelFailed') });
    } finally {
      pending.current = false;
      if (cooldown.isActive()) setBusy(false);
    }
  }

  async function submitSignOut(identity?: Identity) {
    const accountId = identity?.id ?? (session.status === 'access-denied' ? session.accountId : undefined);
    if (pending.current || accountId === undefined) return;
    pending.current = true;
    abortSessionRead.current();
    setBusy(true);
    let revalidate = false;
    if (identity) setSession({ status: 'signed-in', identity });
    try {
      await signOut(accountId);
      try {
        localStorage.setItem(logoutSignalKey, String(performance.timeOrigin + performance.now()));
      } catch {
        // Storage can be blocked. Focus, normal session checks and realtime still verify the cookie.
      }
      if (!cooldown.isActive()) return;
      setSession({ status: 'signed-out' });
    } catch (error) {
      if (!cooldown.isActive() || observeRateLimit(error)) return;
      revalidate = error instanceof ApiHttpError && error.status === 409;
      const notice = authError(error, 'signOutFailed');
      setSession(identity ? { status: 'signed-in', identity, notice } : { status: 'access-denied', notice, accountId });
    } finally {
      pending.current = false;
      if (cooldown.isActive()) {
        setBusy(false);
        if (revalidate) recheckSession();
      }
    }
  }

  const workspace = session.status === 'signed-in' ? {
    identity: session.identity,
    initialPreferences: session.initialPreferences,
    signOut: () => submitSignOut(session.identity),
    updateIdentity: (patch: IdentityPatch) => {
      identityRevision.current += 1;
      setSession((current) => current.status === 'signed-in' && current.identity.id === session.identity.id
        ? { ...current, identity: { ...current.identity, ...patch } }
        : current);
    },
    expireSession,
    recheckSession,
    passwordChanged: () => {
      identityRevision.current += 1;
      abortSessionRead.current();
      setSession({ status: 'signed-out', notice: 'passwordChanged' });
    },
    authenticatorEnabled: () => {
      const enrolledAccount = session.identity.id;
      const revision = ++identityRevision.current;
      setSession((current) => current.status === 'signed-in' && current.identity.id === enrolledAccount
        ? { ...current, identity: { ...current.identity, totp_enrollment: 'enrolled' } }
        : current);
      void readSessionDetails().then((result) => {
        if (result?.data.id !== enrolledAccount || identityRevision.current !== revision) return;
        const { totp_enrollment, totp_backup_codes } = result.data;
        setSession((current) => current.status === 'signed-in' && current.identity.id === enrolledAccount
          ? { ...current, identity: { ...current.identity, totp_enrollment, totp_backup_codes } }
          : current);
      }).catch(() => { /* A successful activation is authoritative; session metadata can refresh later. */ });
    },
    busy, sessionPaused,
    notice: session.notice,
  } as const : undefined;

  return {
    session, workspace, busy, passkeyPhase, coolingDown: cooldown.coolingDown,
    isPending: () => pending.current,
    submitSignIn, submitPasskey, submitAuthenticator, submitSignOut,
    retry: () => retry.current(), checkedOffline, rechecking,
    clearAuthenticatorNotice: () => setSession((current) =>
      current.status === 'authenticator' ? { status: 'authenticator', recoveryAvailable: current.recoveryAvailable } : current),
    leaveAuthenticator,
  };
}

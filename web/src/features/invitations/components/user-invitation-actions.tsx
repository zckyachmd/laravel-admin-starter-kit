import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { issueInvitation, type InvitationChannel } from '../api/invitation-api';
import { invitationCopy } from '@/locales/invitations';

type PendingCopy = { url: string; expiresAt: number; copyUntil: number };
type Notice = 'emailed' | 'previewLog' | 'unknownDelivery' | 'copied' | 'copyFailed' | 'closed' | 'failed' | 'expiredCopy' | 'limited' | 'csrf' | 'forbidden';

export function UserInvitationActions({ locale, user, available, emailAvailable = true, disabled, expireSession }: {
  locale: Locale;
  user: { id: number; name: string; requires_setup?: boolean };
  available: boolean; emailAvailable?: boolean; disabled: boolean; expireSession: () => void;
}) {
  const t = invitationCopy[locale];
  const request = useRef<AbortController | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [expiry, setExpiry] = useState<number>();
  const [pendingCopy, setPendingCopy] = useState<PendingCopy>();

  useLayoutEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!pendingCopy) return;
    const timer = setTimeout(() => {
      setPendingCopy(undefined);
      setExpiry(undefined);
      setNotice('expiredCopy');
    }, Math.min(2_147_483_647, Math.max(0, pendingCopy.copyUntil - Date.now())));
    return () => clearTimeout(timer);
  }, [pendingCopy]);

  async function copy(link: PendingCopy, signal: AbortSignal) {
    if (Date.now() >= link.copyUntil) {
      setPendingCopy(undefined);
      setExpiry(undefined);
      setNotice('expiredCopy');
      return;
    }
    try {
      await navigator.clipboard.writeText(link.url);
      if (signal.aborted) return;
      setNotice('copied');
      setPendingCopy(undefined);
    } catch {
      if (signal.aborted) return;
      setNotice('copyFailed');
      setPendingCopy(link);
    }
  }

  async function issue(channel: InvitationChannel) {
    if (!available || (channel === 'email' && !emailAvailable) || disabled || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setNotice(undefined);
    setExpiry(undefined);
    setPendingCopy(undefined);

    try {
      const invitation = await issueInvitation(user.id, channel, controller.signal);
      if (controller.signal.aborted) return;
      setExpiry(invitation.expiresAt);
      if ('url' in invitation && invitation.url) {
        await copy({ url: invitation.url, expiresAt: invitation.expiresAt,
          copyUntil: Math.min(invitation.expiresAt, Date.now() + 120_000) }, controller.signal);
      } else {
        const delivery = 'delivery' in invitation ? invitation.delivery : undefined;
        setNotice(delivery === 'preview_log' ? 'previewLog' : delivery === 'email' ? 'emailed' : 'unknownDelivery');
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      else setNotice(status === 404 || status === 409 || status === 422 ? 'closed'
        : status === 429 ? 'limited' : status === 419 ? 'csrf' : status === 403 ? 'forbidden' : 'failed');
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function retryCopy() {
    if (!available || disabled || request.current || !pendingCopy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try { await copy(pendingCopy, controller.signal); }
    finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (user.requires_setup !== true) return null;

  const button = 'portal-secondary max-w-full whitespace-normal';
  const status = notice === 'limited' || notice === 'csrf' || notice === 'forbidden' ? authCopy[locale][notice]
    : notice ? t[notice] : undefined;
  const success = notice === 'emailed' || notice === 'copied' || notice === 'previewLog';
  const date = expiry ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(expiry) : undefined;

  return (
    <div className="mt-2 grid gap-2" aria-busy={busy}>
      <p className="font-semibold">{t.setup}</p>
      {available && <div className="flex flex-wrap gap-2">
        {emailAvailable && <button className={button} type="button" disabled={disabled || busy}
          aria-label={`${t.email} · ${user.name}`} onClick={() => void issue('email')}>{t.email}</button>}
        <button className={button} type="button" disabled={disabled || busy}
          aria-label={`${t.copy} · ${user.name}`} onClick={() => void issue('link')}>{t.copy}</button>
      </div>}
      {busy && <p role="status" className="portal-muted">{t.copying}</p>}
      {status && <p className={success ? 'portal-muted' : 'portal-error'} role={success ? 'status' : 'alert'}>{status}</p>}
      {date && <p className="portal-muted">{t.expires}: {date}</p>}
      {pendingCopy && <div className="flex flex-wrap gap-2">
        <button className={button} type="button" disabled={disabled || busy}
          onClick={() => void retryCopy()}>{t.retryCopy}</button>
        <button className={button} type="button" disabled={disabled || busy} onClick={() => {
          setPendingCopy(undefined); setNotice(undefined); setExpiry(undefined);
        }}>{t.dismiss}</button>
      </div>}
    </div>
  );
}

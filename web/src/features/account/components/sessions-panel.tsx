import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { InlineConfirmation } from '../../../components/ui/inline-confirmation';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { listAccountSessions, revokeAccountSession, type AccountSession } from '../api/sessions-api';

const copy = {
  en: {
    heading: 'Recent sessions',
    current: 'Current device · End this session with Sign out.',
    unknown: 'Unknown browser',
    lastActive: 'Last active',
    loading: 'Loading sessions…',
    empty: 'No recent sessions found.',
    refresh: 'Refresh sessions',
    retryList: 'Retry loading sessions',
    loadFailed: 'We couldn’t load recent sessions.',
    revoke: 'End session',
    confirm: 'End this session? You’ll be signed out on that browser.',
    cancel: 'Cancel',
    submit: 'Confirm end session',
    retryRevoke: 'Retry ending session',
    revoking: 'Ending session…',
    ended: 'Session ended.',
    revokeFailed: 'We couldn’t confirm that the session ended. Try again or refresh the list.',
    stale: 'This session can no longer be ended from this list. Refresh sessions to check its status.',
    unavailable: 'Session management is unavailable with this server configuration.',
  },
  id: {
    heading: 'Sesi terbaru',
    current: 'Perangkat saat ini · Pilih Keluar untuk mengakhiri sesi ini.',
    unknown: 'Peramban tidak dikenal',
    lastActive: 'Terakhir aktif',
    loading: 'Memuat sesi…',
    empty: 'Tidak ada sesi terbaru.',
    refresh: 'Muat ulang sesi',
    retryList: 'Coba muat sesi lagi',
    loadFailed: 'Sesi terbaru tidak dapat dimuat.',
    revoke: 'Akhiri sesi',
    confirm: 'Akhiri sesi ini? Anda akan keluar dari peramban tersebut.',
    cancel: 'Batal',
    submit: 'Konfirmasi akhiri sesi',
    retryRevoke: 'Coba akhiri sesi lagi',
    revoking: 'Mengakhiri sesi…',
    ended: 'Sesi telah berakhir.',
    revokeFailed: 'Kami tidak dapat memastikan sesi telah berakhir. Coba lagi atau muat ulang daftar.',
    stale: 'Sesi ini tidak dapat diakhiri dari daftar ini. Muat ulang sesi untuk memeriksa statusnya.',
    unavailable: 'Pengelolaan sesi tidak tersedia dengan konfigurasi server ini.',
  },
};

type Failure = 'loadFailed' | 'revokeFailed' | 'unavailable' | 'stale' | 'forbidden' | 'csrf' | 'limited';

function sessionError(error: unknown, fallback: 'loadFailed' | 'revokeFailed'): Failure {
  switch (error instanceof ApiHttpError ? error.status : undefined) {
    case 403: return 'forbidden';
    case 404:
    case 409: return fallback === 'revokeFailed' ? 'stale' : fallback;
    case 419: return 'csrf';
    case 429: return 'limited';
    case 503: return 'unavailable';
    default: return fallback;
  }
}

export function SessionsPanel({ locale, expireSession, controlsDisabled, revoking, runRevoke }: {
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  revoking: boolean;
  runRevoke: (revoke: () => Promise<void>) => Promise<void>;
}) {
  const t = copy[locale];
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [sessions, setSessions] = useState<AccountSession[]>();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Failure>();
  const [selected, setSelected] = useState<AccountSession>();
  const [feedback, setFeedback] = useState<Failure | 'ended'>();
  const expireFromList = useEffectEvent(() => expireSession());
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const blocked = controlsDisabled || loading;
  const needsRefresh = feedback === 'stale' || feedback === 'unavailable';

  useEffect(() => {
    const controller = new AbortController();
    listAccountSessions(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSessions(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expireFromList();
      else setLoadError(sessionError(error, 'loadFailed'));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  function refresh() {
    if (blocked) return;
    setLoading(true);
    setLoadError(undefined);
    setSelected(undefined);
    setFeedback(undefined);
    setAttempt((value) => value + 1);
  }

  function confirmRevoke(button: HTMLButtonElement) {
    const token = selected?.session_token;
    if (blocked || needsRefresh || loadError || !token || selected.is_current) return;
    void runRevoke(async () => {
      setFeedback(undefined);
      try {
        await revokeAccountSession({ session_token: token });
        setSessions((rows) => rows?.filter((row) => row.session_token !== token));
        setSelected(undefined);
        setFeedback('ended');
        if (document.activeElement === button) title.current?.focus();
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) expireSession();
        else setFeedback(sessionError(error, 'revokeFailed'));
      }
    });
  }

  function errorText(error: Failure) {
    return error === 'forbidden' || error === 'csrf' || error === 'limited'
      ? authCopy[locale][error]
      : t[error];
  }

  return (
    <section className="portal-panel" aria-labelledby={titleId}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id={titleId} ref={title} tabIndex={-1}>{t.heading}</h2>
        <button className="portal-secondary" type="button" aria-disabled={blocked} onClick={refresh}>
          {loadError ? t.retryList : t.refresh}
        </button>
      </header>
      <p role="status">{loading ? t.loading : revoking ? t.revoking : feedback === 'ended' ? t.ended : ''}</p>
      {loadError && <p className="portal-error" role="alert">{errorText(loadError)}</p>}
      {sessions?.length === 0 && <p>{t.empty}</p>}
      {!!sessions?.length && (
        <ul role="list" className="mt-3 space-y-3">
          {sessions.map((session) => {
            const browser = session.device_label || t.unknown;
            const isSelected = session === selected;
            return (
              <li key={session.session_token ?? "current"} className="border-t border-[var(--line)] pt-3">
                <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                  <strong className="min-w-0 [overflow-wrap:anywhere]">{browser}</strong>
                  {session.is_current && (
                    <span className="rounded-full border border-[var(--line)] bg-[var(--canvas)] px-2 py-0.5 text-xs text-[var(--muted)]">
                      {t.current}
                    </span>
                  )}
                </div>
                <p className="text-sm">{t.lastActive}{' '}<time dateTime={session.last_active_at}>{dateTime.format(new Date(session.last_active_at))}</time></p>
                {!session.is_current && session.session_token && (
                  <button ref={isSelected ? trigger : undefined} className="portal-secondary mt-2" type="button"
                    aria-label={`${t.revoke} · ${browser}`} aria-expanded={isSelected}
                    disabled={blocked || !!loadError || needsRefresh}
                    onClick={() => { setSelected(isSelected ? undefined : session); setFeedback(undefined); }}>
                    {t.revoke}
                  </button>
                )}
                {isSelected && (
                  <InlineConfirmation prompt={t.confirm}>
                    {feedback && feedback !== 'ended' && <p className="portal-error" role="alert">{errorText(feedback)}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="portal-secondary" type="button" aria-disabled={controlsDisabled} onClick={() => {
                        if (controlsDisabled) return;
                        (needsRefresh ? title.current : trigger.current)?.focus();
                        setSelected(undefined);
                        if (!needsRefresh) setFeedback(undefined);
                      }}>{t.cancel}</button>
                      <button className="portal-button" type="button" aria-disabled={blocked || needsRefresh}
                        onClick={(event) => confirmRevoke(event.currentTarget)}>{feedback && !needsRefresh ? t.retryRevoke : t.submit}</button>
                    </div>
                  </InlineConfirmation>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!selected && needsRefresh && <p className="portal-error" role="alert">{errorText(feedback)}</p>}
    </section>
  );
}

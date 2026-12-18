import { useDisplayTimeZone } from '@/lib/display-time-zone';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { useEffect, useRef, useState } from 'react';
import { PortalLink } from '@/lib/portal-routing';
import { workspacePaths } from '@/app/portal-paths';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiHttpError } from '@/lib/api/errors';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { decideTeamInvitation, readTeamInvitation, type TeamInvitationContext } from '../api/team-invitation-recipient';

type State = 'checking' | 'invalid' | 'signedOut' | 'unavailable' | 'ready' | 'accepted' | 'declined';

function failure(error: unknown): State {
  if (error instanceof ApiHttpError) {
    if (error.status === 401) return 'signedOut';
    if ([403, 404, 409, 410, 422].includes(error.status)) return 'invalid';
  }
  return 'unavailable';
}

export function TeamInvitationPage({ locale, token, clearToken, onChangeLocale }: {
  locale: Locale; token?: string; clearToken: () => void; onChangeLocale: (locale: Locale) => void;
}) {
  const [state, setState] = useState<State>(token ? 'checking' : 'invalid');
  const [context, setContext] = useState<TeamInvitationContext>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const action = useRef<AbortController | null>(null);
  const clear = useRef(clearToken);
  const t = teamInvitationCopy[locale];
  const timeZone = useDisplayTimeZone();
  const nextLanguage = alternativeLocale(locale);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void readTeamInvitation(token, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setContext(data);
      setState('ready');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const result = failure(error);
      if (result === 'invalid' || result === 'signedOut') clear.current();
      setState(result);
    });
    return () => controller.abort();
  }, [token, attempt]);

  useEffect(() => () => {
    action.current?.abort();
    // StrictMode probes cleanup on the same route; an actual navigation discards the in-memory secret.
    if (window.location.pathname.replace(/\/$/, '') !== workspacePaths.teamInvitation) clear.current();
  }, []);

  async function decide(decision: 'accept' | 'decline') {
    if (!token || action.current || state !== 'ready') return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    try {
      await decideTeamInvitation(token, decision, controller.signal);
      if (controller.signal.aborted) return;
      clear.current();
      setContext(undefined);
      setState(decision === 'accept' ? 'accepted' : 'declined');
    } catch (error) {
      if (controller.signal.aborted) return;
      const result = failure(error);
      if (result === 'invalid' || result === 'signedOut') clear.current();
      setContext(undefined);
      setState(result);
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const link = (state === 'signedOut' ? workspacePaths.login : workspacePaths.dashboard) + `?lang=${locale}`;
  return <div className="auth" lang={locale}>
    <header className="auth-header">
      <div className="portal-brand"><span aria-hidden="true" className="portal-mark">{authCapabilities().app_name.match(/\p{L}|\p{N}/u)?.[0].toUpperCase() ?? 'P'}</span> {authCapabilities().app_name}</div>
      <Button variant="secondary" aria-label={localeNames[nextLanguage]} onClick={() => onChangeLocale(nextLanguage)}>
        {nextLanguage.toUpperCase()}
      </Button>
    </header>
    <main className="auth-content">
      <section className="ui-panel mx-auto w-full max-w-xl space-y-4" aria-labelledby="team-invitation-title" aria-busy={busy}>
        <h1 id="team-invitation-title" className="ui-title">{t.title}</h1>
        {state === 'ready' && context ? <>
          <p>{t.from} <strong>{context.team_name}</strong>.</p>
          <p className="ui-muted">{t.expires}: <time dateTime={context.expires_at}>
            {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(context.expires_at))}
          </time></p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void decide('accept')}>{t.accept}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void decide('decline')}>{t.decline}</Button>
          </div>
        </> : state !== 'ready' && (state === 'invalid' || state === 'unavailable'
          ? <Alert variant="destructive"><AlertDescription>{t[state]}</AlertDescription></Alert>
          : <p role="status">{t[state]}</p>)}
        {state === 'unavailable' && <Button variant="secondary" onClick={() => {
          setState('checking'); setAttempt(attempt + 1);
        }}>{t.retry}</Button>}
        {!busy && state !== 'checking' && <PortalLink className="ui-button-secondary inline-flex items-center" to={link}
          onClick={clearToken}>{state === 'signedOut' ? t.login : t.back}</PortalLink>}
      </section>
    </main>
  </div>;
}

import { CircleCheckIcon, MinusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { teamInvitationCopy } from '@/locales/team-invitations';
import './invitation-decision.css';

export type InvitationDecision = 'accept' | 'decline';
export type DecisionContext = { team_name: string; expires_at: string; inviter_name?: string | null };

export function InvitationDecisionPanel({ context, locale, busy, outcome, decide }: {
  context: DecisionContext; locale: Locale; busy: boolean; outcome?: 'accepted' | 'declined';
  decide: (choice: InvitationDecision) => void;
}) {
  const t = teamInvitationCopy[locale];
  const timeZone = useDisplayTimeZone();
  const [choice, setChoice] = useState<InvitationDecision>();
  const back = useRef<HTMLButtonElement>(null);
  const accept = useRef<HTMLButtonElement>(null);
  const decline = useRef<HTMLButtonElement>(null);
  const outcomeMessage = useRef<HTMLDivElement>(null);
  const returnTo = useRef<InvitationDecision | undefined>(undefined);

  useEffect(() => {
    if (outcome) outcomeMessage.current?.focus({ preventScroll: true });
    else if (choice) back.current?.focus({ preventScroll: true });
    else if (returnTo.current) (returnTo.current === 'accept' ? accept : decline).current?.focus({ preventScroll: true });
  }, [choice, outcome]);

  if (outcome) return <div className="invitation-result" role="status" tabIndex={-1} ref={outcomeMessage}>
    <span className="invitation-result-icon">{outcome === 'accepted' ? <CircleCheckIcon size={18} aria-hidden="true" /> : <MinusIcon size={18} aria-hidden="true" />}</span>
    <div><h3>{outcome === 'accepted' ? t.acceptedTitle : t.declinedTitle}</h3><p>{outcome === 'accepted' ? t.acceptedTeam(context.team_name) : t.declinedTeam(context.team_name)}</p></div>
  </div>;

  const expiresAt = new Date(context.expires_at);
  return <div className="invitation-decision" onKeyDown={(event) => {
    if (event.key === 'Escape' && choice && !busy) { event.preventDefault(); event.stopPropagation(); setChoice(undefined); }
  }}>
    {choice ? <>
      <div><h3>{choice === 'accept' ? t.confirmJoin : t.confirmDecline}</h3>
        <p>{choice === 'accept' ? t.acceptEffect(context.team_name) : t.declineEffect(context.team_name)}</p></div>
      {busy && <p role="status" className="ui-muted">{t.savingDecision}</p>}
      <div className="invitation-decision-actions">
        <Button ref={back} variant="secondary" disabled={busy} onClick={() => setChoice(undefined)}>{t.backDecision}</Button>
        <Button className={choice === 'decline' ? 'invitation-decision-destructive' : undefined} disabled={busy}
          onClick={() => decide(choice)}>{busy ? t.savingDecision : choice === 'accept' ? t.confirmJoinAction : t.confirmDeclineAction}</Button>
      </div>
    </> : <>
      <dl className="invitation-decision-facts">
        <div><dt>{t.team}</dt><dd>{context.team_name}</dd></div>
        {context.inviter_name?.trim() && <div><dt>{t.invitedBy}</dt><dd>{context.inviter_name}</dd></div>}
        <div><dt>{t.expires}</dt><dd><time dateTime={context.expires_at}>
          {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(expiresAt)}
        </time></dd></div>
      </dl>
      <p className="ui-muted">{t.confirmHint}</p>
      <div className="invitation-decision-actions">
        <Button ref={decline} variant="secondary" onClick={() => { returnTo.current = 'decline'; setChoice('decline'); }}>{t.decline}</Button>
        <Button ref={accept} onClick={() => { returnTo.current = 'accept'; setChoice('accept'); }}>{t.accept}</Button>
      </div>
    </>}
  </div>;
}

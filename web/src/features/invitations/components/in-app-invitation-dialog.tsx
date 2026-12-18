import { useEffect, useRef, useState } from 'react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { decideInAppInvitation, readInAppInvitation, type InAppInvitation } from '../api/in-app-invitations';
import { InvitationDecisionPanel, type InvitationDecision } from './invitation-decision';

export function InAppInvitationDialog({ id, accountId, locale, close, restoreFocus, onDecision, expireSession }: {
  id: string; accountId: string; locale: Locale; close: () => void; restoreFocus?: () => void;
  onDecision?: (status: 'accepted' | 'declined') => void; expireSession?: () => void;
}) {
  const [item, setItem] = useState<InAppInvitation>();
  const [error, setError] = useState<'invalid' | 'unavailable' | 'rateLimited'>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const request = useRef<AbortController | null>(null);
  const currentExpire = useRef(expireSession);
  currentExpire.current = expireSession;
  const t = teamInvitationCopy[locale];

  useEffect(() => {
    const controller = new AbortController();
    void readInAppInvitation(id, accountId, controller.signal).then((next) => {
      if (!controller.signal.aborted) setItem(next);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) currentExpire.current?.();
      setError(status === 429 ? 'rateLimited' : status && [401, 403, 404, 409, 410, 422].includes(status) ? 'invalid' : 'unavailable');
    });
    return () => { controller.abort(); request.current?.abort(); };
  }, [accountId, id, reload]);

  function refresh() {
    setItem(undefined); setError(undefined); setReload((prior) => prior + 1);
  }
  async function decide(choice: InvitationDecision) {
    if (request.current || item?.status !== 'pending') return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      await decideInAppInvitation(id, accountId, choice, controller.signal);
      if (controller.signal.aborted) return;
      const result = choice === 'accept' ? 'accepted' : 'declined';
      setItem({ ...item, status: result });
      onDecision?.(result);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) currentExpire.current?.();
      if (status && [403, 404, 409, 410, 422].includes(status)) refresh();
      else {
        setItem(undefined);
        setError(status === 429 ? 'rateLimited' : status === 401 ? 'invalid' : 'unavailable');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const finished = item?.status === 'accepted' || item?.status === 'declined';
  const openChoice = item?.status === 'pending';
  return <Dialog open onOpenChange={(open) => { if (!open && !request.current) close(); }}>
    <DialogContent className="invitation-dialog" onCloseAutoFocus={(event) => { if (restoreFocus) { event.preventDefault(); restoreFocus(); } }}>
      <DialogHeader title={t.title} closeLabel={t.closeDetails} />
      <div className="invitation-dialog-body">
        <DialogDescription>{t.inboxHint}</DialogDescription>
        {error ? <Alert variant="warning" dismissible={false}>
          <AlertDescription>{t[error]}</AlertDescription>
          {error === 'unavailable' && <AlertAction><Button variant="secondary" onClick={refresh}>{t.retry}</Button></AlertAction>}
        </Alert> : !item ? <p role="status" className="ui-muted">{t.checking}</p>
          : openChoice || finished
            ? <InvitationDecisionPanel context={item} locale={locale} busy={busy} outcome={finished ? item.status as 'accepted' | 'declined' : undefined}
              decide={(choice) => void decide(choice)} />
            : <p role="status" className="ui-muted">{t.status[item.status]}</p>}
        {!openChoice && <div className="invitation-decision-actions"><DialogClose asChild><Button variant="secondary">{t.close}</Button></DialogClose></div>}
      </div>
    </DialogContent>
  </Dialog>;
}

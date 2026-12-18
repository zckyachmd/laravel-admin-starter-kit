import { MailPlusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { readPendingInvitations, type InAppInvitation } from '../api/in-app-invitations';
import { InAppInvitationDialog } from './in-app-invitation-dialog';

export function PendingInvitations({ accountId, locale, disabled, recheckAccess }: {
  accountId: string; locale: Locale; disabled: boolean; recheckAccess: () => void;
}) {
  const [pending, setPending] = useState<InAppInvitation[]>([]);
  const [selected, setSelected] = useState<string>();
  const result = useRef<'accepted' | 'declined' | undefined>(undefined);
  const opener = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const t = teamInvitationCopy[locale];

  useEffect(() => {
    const controller = new AbortController();
    void readPendingInvitations(accountId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setPending(rows);
    }).catch(() => { /* No invitation is advertised without an authorized server result. */ });
    return () => controller.abort();
  }, [accountId]);

  if (!pending.length && !selected) return null;
  return <section className="mt-4 grid gap-2">
    <h2 className="text-sm font-semibold" ref={heading} tabIndex={-1}>{t.pendingTitle}</h2>
    {pending.map((item) => <Button key={item.id} disabled={disabled} variant="secondary" onClick={(event) => {
      opener.current = event.currentTarget;
      result.current = undefined;
      setSelected(item.id);
    }}><MailPlusIcon size={16} aria-hidden="true" />{item.team_name}</Button>)}
    {selected && <InAppInvitationDialog id={selected} accountId={accountId} locale={locale}
      onDecision={(status) => { result.current = status; }}
      close={() => {
        setSelected(undefined);
        if (result.current) setPending((rows) => rows.filter((row) => row.id !== selected));
        if (result.current === 'accepted') recheckAccess();
      }}
      restoreFocus={() => {
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
        else heading.current?.focus({ preventScroll: true });
      }} />}
  </section>;
}

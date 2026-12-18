import { ChevronRightIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { HistoryEventChanges, HistoryEventDialog, HistoryEventSection } from '@/components/history-event-dialog';
import type { Locale } from '@/locales';
import { auditEventLabel, auditTrailCopy } from '@/locales/audit-trail';
import type { AuditPage } from './audit-trail-api';
import { teamAuditCopy, teamAuditEvent } from './team-audit-event';

export function TeamAuditEvents({ rows, locale, timestamp, teamName }: {
  rows: AuditPage['data']; locale: Locale; timestamp: Intl.DateTimeFormat; teamName?: string;
}) {
  const [selected, setSelected] = useState<AuditPage['data'][number]>();
  const opener = useRef<HTMLButtonElement>(null);
  const ui = teamAuditCopy[locale];
  const t = auditTrailCopy[locale];
  const details = selected && rows.includes(selected) ? teamAuditEvent(selected, locale, teamName) : undefined;
  return <>
    <ul className="divide-y divide-[var(--line)]">
      {rows.map((row, index) => <li key={row.event + ':' + row.occurred_at + ':' + index}>
        <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded px-2 py-2 text-start hover:bg-[var(--canvas)] focus-visible:outline-2"
          onClick={(event) => { opener.current = event.currentTarget; setSelected(row); }}>
          <span className="min-w-0 flex-1 font-medium">{auditEventLabel(row.event, locale) ?? t.unknown}</span>
          <time className="ui-muted text-end text-sm" dateTime={row.occurred_at}>{timestamp.format(new Date(row.occurred_at))}</time>
          <ChevronRightIcon size={14} className="ui-muted shrink-0" aria-hidden="true" />
        </button>
      </li>)}
    </ul>
    <HistoryEventDialog open={Boolean(details)} onClose={() => setSelected(undefined)} opener={opener}
      context={t.title} title={details?.title ?? ''} detailsLabel={ui.closeDetails} closeLabel={ui.close}
      facts={details && selected ? [
        { label: ui.when, value: <time dateTime={selected.occurred_at}>{timestamp.format(new Date(selected.occurred_at))}</time> },
        ...details.facts,
      ] : []}>
      {!!details?.outcomes.length && <HistoryEventSection label={ui.outcome}>{details.outcomes.join(' · ')}</HistoryEventSection>}
      <HistoryEventChanges label={ui.changes} beforeLabel={ui.before} afterLabel={ui.after} changes={details?.changes ?? []} />
    </HistoryEventDialog>
  </>;
}

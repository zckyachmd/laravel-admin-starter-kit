import { InfoIcon, UsersRoundIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import './directory-stats.css';

function StatusInfo({ name, description }: { name: string; description: string }) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(6);
  const anchor = useRef<HTMLButtonElement>(null);
  const touchWasOpen = useRef<boolean | undefined>(undefined);

  function changeOpen(next: boolean) {
    const button = anchor.current;
    const panel = button?.closest('.users-metrics');
    if (next && button && panel) {
      // Keep the arrow aligned to the info icon but the popup clear of the counts.
      setOffset(Math.max(6, panel.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom + 3));
    }
    setOpen(next);
  }

  return <Tooltip open={open} onOpenChange={changeOpen}>
    <TooltipTrigger ref={anchor} type="button" className="users-metric-info" aria-label={name}
      onPointerDown={(event) => { touchWasOpen.current = event.pointerType === 'touch' ? open : undefined; }}
      onClick={(event) => {
        if (touchWasOpen.current === undefined || event.detail === 0) return;
        event.preventDefault();
        changeOpen(!touchWasOpen.current);
        touchWasOpen.current = undefined;
      }}>
      <InfoIcon size={13} aria-hidden="true" />
    </TooltipTrigger>
    <TooltipContent side="bottom" sideOffset={offset} collisionPadding={8} className="users-metric-tooltip">
      {description}
    </TooltipContent>
  </Tooltip>;
}

export function DirectoryStats({ locale, stats, pending }: {
  locale: Locale;
  stats?: { total: number; active: number; disabled: number };
  pending: boolean;
}) {
  const copy = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const number = new Intl.NumberFormat(locale);
  const statuses = [
    { kind: 'active', label: copy.active, value: stats?.active, description: ui.activeMetricHint },
    { kind: 'disabled', label: copy.disabled, value: stats?.disabled, description: ui.disabledMetricHint },
  ] as const;

  function valueOf(value?: number) {
    return typeof value === 'number' ? number.format(value) : pending ? <Skeleton aria-hidden="true" /> : '—';
  }

  return <TooltipProvider>
    <dl className="users-metrics">
      <div className="users-metric" data-kind="total">
        <dt><span className="users-metric-icon" aria-hidden="true"><UsersRoundIcon size={16} /></span>{ui.total}</dt>
        <dd>{valueOf(stats?.total)}</dd>
      </div>
      {statuses.map(({ kind, label, value, description }) => <div key={kind} className="users-metric" data-kind={kind}>
        <dt>
          <span className="users-metric-dot" aria-hidden="true" />
          <span className="users-metric-label">
            <span>{label}</span>
            <StatusInfo name={ui.metricInfo(label)} description={description} />
          </span>
        </dt>
        <dd>{valueOf(value)}</dd>
      </div>)}
    </dl>
  </TooltipProvider>;
}

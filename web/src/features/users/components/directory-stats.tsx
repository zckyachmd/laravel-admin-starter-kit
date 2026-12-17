import { InfoIcon, UsersRoundIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import './directory-stats.css';

function StatusInfo({ name, description, open, anotherOpen, onOpenChange }: {
  name: string; description: string; open: boolean; anotherOpen: boolean; onOpenChange: (open: boolean) => void;
}) {
  const touchWasOpen = useRef<boolean | undefined>(undefined);

  return <Tooltip open={open} onOpenChange={onOpenChange}>
    <TooltipTrigger type="button" className="users-metric-info" aria-label={name}
      onPointerEnter={(event) => {
        // Check the newly entered status even while the prior tooltip's hover corridor is active.
        if (event.pointerType === 'mouse' && anotherOpen) onOpenChange(true);
      }}
      onPointerDown={(event) => { touchWasOpen.current = event.pointerType === 'touch' ? open : undefined; }}
      onClick={(event) => {
        if (touchWasOpen.current === undefined || event.detail === 0) return;
        event.preventDefault();
        onOpenChange(!touchWasOpen.current);
        touchWasOpen.current = undefined;
      }}>
      <InfoIcon size={13} aria-hidden="true" />
    </TooltipTrigger>
    <TooltipContent side="top" collisionPadding={8} className="users-metric-tooltip">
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
  const [openHint, setOpenHint] = useState<'active' | 'disabled'>();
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
            <StatusInfo name={ui.metricInfo(label)} description={description} open={openHint === kind} anotherOpen={openHint !== undefined && openHint !== kind}
              onOpenChange={(open) => setOpenHint((current) => open ? kind : current === kind ? undefined : current)} />
          </span>
        </dt>
        <dd>{valueOf(value)}</dd>
      </div>)}
    </dl>
  </TooltipProvider>;
}

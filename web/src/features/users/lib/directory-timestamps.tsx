import { useMemo } from 'react';
import type { Locale } from '@/locales';
import { directoryUi } from '@/locales/users';
import { useDisplayTimeZone } from '@/lib/display-time-zone';

export function useDirectoryTimestampFormat(locale: Locale) {
  const timeZone = useDisplayTimeZone();
  return useMemo(() => ({
    absolute: new Intl.DateTimeFormat(locale, {
      timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }),
    date: new Intl.DateTimeFormat(locale, { timeZone, year: 'numeric', month: 'short', day: 'numeric' }),
    relative: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
  }), [locale, timeZone]);
}

const relativeUnits = [['year', 365 * 24], ['month', 30 * 24], ['day', 24], ['hour', 1], ['minute', 1 / 60]] as const;

export function formatDirectoryRelative(date: Date, format: Intl.RelativeTimeFormat, now = Date.now()) {
  const hours = (date.getTime() - now) / 3_600_000;
  const [unit, divisor] = relativeUnits.find(([, hoursPerUnit]) => Math.abs(hours) >= hoursPerUnit) ?? ['minute', 1 / 60];
  return format.format(Math.trunc(hours / divisor), unit);
}

export function DirectoryTimestamp({ value, locale, relative = false, format }: {
  value?: string | null; locale: Locale; relative?: boolean; format: ReturnType<typeof useDirectoryTimestampFormat>;
}) {
  const date = typeof value === 'string' ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return <span className="ui-muted">{directoryUi[locale].notRecorded}</span>;
  const exact = format.absolute.format(date);
  return <time dateTime={date.toISOString()} title={exact}>
    <span aria-hidden="true">{relative ? formatDirectoryRelative(date, format.relative) : format.date.format(date)}</span>
    <span className="sr-only">{exact}</span>
  </time>;
}

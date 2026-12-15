import { useEffect, useId, useMemo, useState } from 'react';
import type { Locale } from '@/locales';
import { dashboardClock, minuteDelay } from '../lib/dashboard-clock';

export function DashboardHero({ name, locale, timeZone }: { name: string; locale: Locale; timeZone?: string }) {
  const wave = useId();
  const [now, setNow] = useState(() => new Date());
  const deviceTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const format = useMemo(() => dashboardClock(locale, timeZone ?? deviceTimeZone), [locale, timeZone, deviceTimeZone]);

  useEffect(() => {
    let timer: number | undefined;
    function sync() {
      window.clearTimeout(timer);
      const time = Date.now();
      setNow(new Date(time));
      timer = window.setTimeout(sync, minuteDelay(time));
    }

    function onVisibility() {
      if (!document.hidden) sync();
    }

    sync();
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timeZone]);

  const display = format(now, name);

  return (
    <div className="dashboard-hero">
      <svg className="dashboard-hero-waves" viewBox="0 0 425 115" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
        <defs>
          <path id={wave} d="M-10 107C69 107 76 13 147 13s91 70 155 70 67-59 133-59" />
        </defs>
        {[0, 12, 24, 36, 48].map((offset) => (
          <use key={offset} href={`#${wave}`} y={offset} stroke="currentColor" />
        ))}
      </svg>
      <span className="dashboard-hero-home" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6" />
        </svg>
      </span>
      <div className="dashboard-hero-greeting">
        <h2>{display.greeting}</h2>
        <p>{display.note}</p>
      </div>
      <div className="dashboard-hero-clock">
        <div className="dashboard-clock-reading">
          <time dateTime={now.toISOString()}>{display.time}</time>
          {display.zone && <span>{display.zone}</span>}
        </div>
        <time className="dashboard-clock-date" dateTime={display.dateKey}>{display.date}</time>
      </div>
    </div>
  );
}

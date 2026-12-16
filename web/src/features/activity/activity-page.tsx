import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { activityCopy as copy } from '@/locales/activity';

type ListActivity = operations['listPortalActivity'];
type Activity = ListActivity['responses'][200]['content']['application/json'];
type ActivityRow = Activity['data'][number];
type ActivityKind = NonNullable<NonNullable<ListActivity['parameters']['query']>['kind']>;
const kinds = ['all', 'actions', 'visits'] as const satisfies readonly ActivityKind[];

const legacyModules = {
  display_name_changed: 'account',
  account_profile_updated: 'account',
  user_activated: 'users',
  user_deactivated: 'users',
  user_directory_exported: 'users',
} as const satisfies Record<Exclude<ActivityRow['event'], 'module_visited'>, NonNullable<ActivityRow['module']>>;

function activityModule(item: ActivityRow) {
  return item.event === 'module_visited' ? item.module : legacyModules[item.event];
}

export function ActivityPage({ locale, expireSession, teamId }: { locale: Locale; expireSession: () => void; teamId?: number }) {
  const t = copy[locale];
  const [kind, setKind] = useState<ActivityKind>('all');
  const [result, setResult] = useState<Activity | 'failed' | 'forbidden'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);
  const timeZone = useDisplayTimeZone();
  const timestamp = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const query = { kind };
    (teamId === undefined
      ? api.GET('/api/v1/activity', { signal, params: { query } })
      : api.GET('/api/v1/teams/{team}/activity', { signal, params: { path: { team: teamId }, query } })).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      else if (response.status === 403) setResult('forbidden');
      else setResult(data ?? 'failed');
    }).catch(() => {
      if (!controller.signal.aborted) setResult('failed');
    });
    return () => controller.abort();
  }, [attempt, kind, teamId]);

  return <>
    <h1 className="ui-title">{t.title}</h1>
    <p className="ui-muted">{t.description}</p>
    <section className="ui-panel mt-5" aria-label={t.title}>
      <div role="group" aria-label={t.filter}
        className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-1">
        {kinds.map((value) => <Button key={value} variant={value === kind ? 'secondary' : 'ghost'}
          className="min-h-8! min-w-0! rounded-md! px-3! py-1! text-sm"
          aria-pressed={value === kind} onClick={() => {
            if (value !== kind) {
              setResult(undefined);
              setKind(value);
            }
          }}>{t.filters[value]}</Button>)}
      </div>
      {!result && <div role="status" className="mt-3">
        <span className="sr-only">{t.loading}</span>
        <div aria-hidden="true" className="divide-y divide-[var(--line)] motion-safe:animate-pulse">
          {[0, 1, 2].map((row) => <div key={row} className="grid grid-cols-[minmax(0,2fr)_1fr_1fr_1fr] gap-3 py-3">
            <span className="h-3 w-5/6 rounded bg-[var(--line)]" />
            <span className="h-3 w-2/3 rounded bg-[var(--line)]" />
            <span className="h-3 w-3/4 rounded bg-[var(--line)]" />
            <span className="h-3 w-4/5 rounded bg-[var(--line)]" />
          </div>)}
        </div>
      </div>}
      {result === 'forbidden' ? (
        <Alert className="mt-3" variant="warning"><AlertDescription>{t.forbidden}</AlertDescription></Alert>
      ) : result === 'failed' ? (
        <Alert className="mt-3" variant="warning">
          <AlertDescription>{t.failed}</AlertDescription>
          <AlertAction><Button variant="secondary" onClick={() => {
            setResult(undefined);
            setAttempt((current) => current + 1);
          }}>{t.retry}</Button></AlertAction>
        </Alert>
      ) : result && (result.data.length === 0 ? <p className="ui-muted mt-3" role="status">{t.empty[kind]}</p> : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table role="table" className="w-full table-fixed text-left text-sm max-sm:block" aria-label={t.title}>
              <thead role="rowgroup" className="font-medium max-sm:sr-only">
                <tr role="row">
                  <th role="columnheader" className="w-[34%] px-2 py-2" scope="col">{t.event}</th>
                  <th role="columnheader" className="w-[18%] px-2 py-2" scope="col">{t.module}</th>
                  <th role="columnheader" className="w-[24%] px-2 py-2" scope="col">{t.actor}</th>
                  <th role="columnheader" className="w-[24%] px-2 py-2" scope="col">{t.time}</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="max-sm:block">{result.data.map((item, index) => {
                const module = activityModule(item);
                const actor = item.actor_name?.trim() || `${t.account} #${item.actor_id}`;
                return <tr key={index} role="row" className="border-t border-[var(--line)] align-top max-sm:grid max-sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:py-3">
                  <th role="rowheader" scope="row" className="font-medium sm:px-2 sm:py-3">{t[item.event]}</th>
                  <td role="cell" className="max-sm:text-right sm:px-2 sm:py-3">{module ? t.modules[module] : t.noModule}</td>
                  <td role="cell" className="wrap-anywhere max-sm:text-xs sm:px-2 sm:py-3">{actor}</td>
                  <td role="cell" className="max-sm:text-right max-sm:text-xs sm:px-2 sm:py-3"><time dateTime={item.occurred_at}>{timestamp.format(new Date(item.occurred_at))}</time></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          {result.has_more && <p className="ui-muted mt-3 text-sm">{t.limited}</p>}
        </>
      ))}
    </section>
  </>;
}

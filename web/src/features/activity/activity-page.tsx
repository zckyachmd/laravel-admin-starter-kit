import { portalActivityCopy as copy } from '@/locales/activity';
import { useEffect, useEffectEvent, useState } from 'react';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';
import type { Locale } from '@/locales';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

type Activity = operations['listPortalActivity']['responses'][200]['content']['application/json'];
type ActivityRow = Activity['data'][number];
const legacyModules = {
  display_name_changed: 'account',
  user_activated: 'users',
  user_deactivated: 'users',
  user_directory_exported: 'users',
} as const satisfies Record<Exclude<ActivityRow['event'], 'module_visited'>, NonNullable<ActivityRow['module']>>;

function activityModule(item: ActivityRow) {
  return item.event === 'module_visited' ? item.module : legacyModules[item.event];
}

export function ActivityPage({ locale, expireSession }: { locale: Locale; expireSession: () => void }) {
  const t = copy[locale];
  const [result, setResult] = useState<Activity | 'failed' | 'forbidden'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);
  const timestamp = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/activity', { signal: controller.signal }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      else if (response.status === 403) setResult('forbidden');
      else setResult(data ?? 'failed');
    }).catch(() => {
      if (!controller.signal.aborted) setResult('failed');
    });
    return () => controller.abort();
  }, [attempt]);

  return <>
    <h1 className="portal-title">{t.title}</h1>
    <p className="portal-muted">{t.description}</p>
    <section className="portal-panel mt-5" aria-label={t.title}>
      {!result && <p role="status">{t.loading}</p>}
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
      ) : result && (result.data.length === 0 ? <p className="mt-2" role="status">{t.empty}</p> : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-72 text-left" aria-label={t.title}>
              <thead><tr>
                <th className="pb-2 pr-2" scope="col">{t.event}</th>
                <th className="pb-2 pr-2" scope="col">{t.module}</th>
                <th className="pb-2 pr-2" scope="col">{t.actor}</th>
                <th className="pb-2" scope="col">{t.time}</th>
              </tr></thead>
              <tbody>{result.data.map((item, index) => {
                const module = activityModule(item);
                return <tr key={index} className="border-t border-[var(--line)] align-top">
                  <th scope="row" className="py-2 pr-2 font-medium">{t[item.event]}</th>
                  <td className="py-2 pr-2">{module ? t.modules[module] : t.noModule}</td>
                  <td className="py-2 pr-2">{t.account} #{item.actor_id}</td>
                  <td className="py-2"><time dateTime={item.occurred_at}>{timestamp.format(new Date(item.occurred_at))}</time></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          {result.has_more && <p className="mt-2 text-sm text-[var(--muted)]">{t.limited}</p>}
        </>
      ))}
    </section>
  </>;
}

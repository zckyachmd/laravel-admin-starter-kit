import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { activityCopy as copy } from '@/locales/activity';

import { TeamSectionHeading } from '@/features/teams/components/team-detail-header';
import { TeamActivityList, teamActivityCopy } from './team-activity-list';
import { useActivityQuery, type ActivityKind, type ActivityRow, type TeamActivityRow } from './use-activity-query';

const kinds = ['all', 'actions', 'visits'] as const satisfies readonly ActivityKind[];

const legacyModules = {
  display_name_changed: 'account',
  account_profile_updated: 'account',
  user_activated: 'users',
  user_deactivated: 'users',
  user_directory_exported: 'users',
} as const satisfies Record<Exclude<ActivityRow['event'], 'module_visited'>, NonNullable<ActivityRow['module']>>;

function activityModule(item: TeamActivityRow) {
  return item.event === 'module_visited' ? item.module : Object.hasOwn(legacyModules, item.event)
    ? legacyModules[item.event as keyof typeof legacyModules] : undefined;
}

type ActivityPageProps = { accountId: string; locale: Locale; expireSession: () => void; teamId?: string; embedded?: boolean };

export function ActivityPage(props: ActivityPageProps) {
  return <ActivityQueryScope key={`${props.accountId}:${props.teamId ?? 'instance'}`} {...props} />;
}

function ActivityQueryScope(props: ActivityPageProps) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: {
    gcTime: 0,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  } } }));
  return <QueryClientProvider client={client}><ScopedActivity {...props} /></QueryClientProvider>;
}

function ScopedActivity({ accountId, locale, expireSession, teamId, embedded }: ActivityPageProps) {
  const t = copy[locale];
  const { kind, changeKind, result, moreError, loadingMore, coolingDown, reload, loadMore } = useActivityQuery(accountId, teamId, expireSession);
  const timeZone = useDisplayTimeZone();
  const timestamp = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const continuation = typeof result !== 'string' && result?.has_more ? result.next_cursor : undefined;

  const team = teamId !== undefined ? teamActivityCopy[locale] : undefined;
  return <>
    {embedded ? <TeamSectionHeading title={t.title} description={team?.description ?? t.description}/> :
      <><h1 className="ui-title">{t.title}</h1><p className="ui-muted">{team?.description ?? t.description}</p></>}
    <section className={team ? embedded ? undefined : 'mt-5' : 'ui-panel mt-5'} aria-label={team?.title ?? t.title}>
      <div role="group" aria-label={t.filter} data-team-event-tools={embedded || undefined}
        className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-1">
        {kinds.map((value) => <Button key={value} variant={value === kind ? 'secondary' : 'ghost'}
          className={embedded ? "min-w-0 px-3 text-sm" : "min-h-8! min-w-0! rounded-md! px-3! py-1! text-sm"}
          aria-pressed={value === kind} onClick={() => changeKind(value)}>{t.filters[value]}</Button>)}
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
          <AlertAction><Button variant="secondary" disabled={coolingDown} onClick={reload}>{t.retry}</Button></AlertAction>
        </Alert>
      ) : result && <>
        {result.data.length === 0
          ? <p className="ui-muted mt-3" role="status">{result.has_more ? t.noEventsOnPage : t.empty[kind]}</p>
          : team ? <TeamActivityList key={kind} items={result.data} locale={locale} />
          : (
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
                const module = activityModule(item) as ActivityRow['module'];
                const actor = item.actor_name?.trim() || (item.actor_id === null ? t.unavailableAccount : `${t.account} #${item.actor_id}`);
                return <tr key={index} role="row" className="border-t border-[var(--line)] align-top max-sm:grid max-sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:py-3">
                  <th role="rowheader" scope="row" className="font-medium sm:px-2 sm:py-3">{t[item.event as ActivityRow['event']]}</th>
                  <td role="cell" className="max-sm:text-right sm:px-2 sm:py-3">{module ? t.modules[module] : t.noModule}</td>
                  <td role="cell" className="wrap-anywhere max-sm:text-xs sm:px-2 sm:py-3">{actor}</td>
                  <td role="cell" className="max-sm:text-right max-sm:text-xs sm:px-2 sm:py-3"><time dateTime={item.occurred_at}>{timestamp.format(new Date(item.occurred_at))}</time></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        {moreError && <Alert variant="warning" className="mt-3"><AlertDescription>
          {moreError === 'restart' ? t.cursorExpired : t.loadMoreFailed}
        </AlertDescription></Alert>}
        {continuation && <div className="mt-3">
          {moreError === 'restart' ? <Button variant="secondary" disabled={coolingDown} onClick={reload}>{t.restart}</Button>
            : <Button variant="secondary" disabled={loadingMore || coolingDown} aria-busy={loadingMore}
                onClick={loadMore}>{loadingMore ? t.loading : t.loadMore}</Button>}
        </div>}
      </>}
    </section>
  </>;
}

import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { connectionRetryDelay, retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

type ListActivity = operations['listPortalActivity'];
type PortalActivityPage = ListActivity['responses'][200]['content']['application/json'];
type ActivityPage = operations['listTeamActivity']['responses'][200]['content']['application/json'];
export type ActivityRow = PortalActivityPage['data'][number];
export type TeamActivityRow = ActivityPage['data'][number];
export type ActivityKind = NonNullable<NonNullable<ListActivity['parameters']['query']>['kind']>;

class InvalidActivityCursor extends Error {}

export function useActivityQuery(accountId: string, teamId: string | undefined, expireSession: () => void) {
  const client = useQueryClient();
  const expire = useEffectEvent(expireSession);
  const [view, setView] = useState<{ kind: ActivityKind; revision: number; blockedStart?: boolean }>({ kind: 'all', revision: 0 });
  const [denied, setDenied] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const deadline = useRef(0);
  const scope = ['activity', accountId, teamId ?? 'instance'] as const;
  // Reopening a filter starts at page one, without replaying cached pages.
  const key = [...scope, view.kind, view.revision] as const;

  useEffect(() => {
    if (!retryAt) return;
    let timer: ReturnType<typeof setTimeout>;
    function release() {
      if (deadline.current !== retryAt) return;
      if (Date.now() >= retryAt) {
        deadline.current = 0;
        setRetryAt(0);
      } else timer = setTimeout(release, connectionRetryDelay(0, retryAt));
    }
    timer = setTimeout(release, connectionRetryDelay(0, retryAt));
    return () => clearTimeout(timer);
  }, [retryAt]);

  const query = useInfiniteQuery<ActivityPage, Error, InfiniteData<ActivityPage, string | null>, typeof key, string | null>({
    queryKey: key,
    enabled: !denied && !view.blockedStart,
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      // Let a view discarded in the current tick cancel before starting HTTP.
      await Promise.resolve();
      signal.throwIfAborted();
      const params = { kind: view.kind, cursor: pageParam ?? undefined };
      const { response, data } = await (teamId === undefined
        ? api.GET('/api/v1/activity', { signal, params: { query: params } })
        : api.GET('/api/v1/teams/{team}/activity', { signal, params: { path: { team: teamId }, query: params } }));
      if (response.status !== 200) {
        const error = new ApiHttpError(response.status, response.headers.get('Retry-After'));
        if (response.status === 429 && !signal.aborted) {
          const notBefore = retryAfterTime(error);
          if (Number.isFinite(notBefore) && notBefore > Math.max(deadline.current, Date.now())) {
            deadline.current = notBefore;
            setRetryAt(notBefore);
          }
        }
        throw error;
      }
      if (!data) throw new InvalidApiResponse();
      const next = data.next_cursor;
      if (data.has_more && (!next || next === pageParam
        || client.getQueryData<InfiniteData<ActivityPage, string | null>>(key)?.pageParams.includes(next))) {
        throw new InvalidActivityCursor();
      }
      return data;
    },
    getNextPageParam: (last) => last.has_more ? last.next_cursor : undefined,
  });

  const status = query.error instanceof ApiHttpError ? query.error.status : undefined;
  const scopeDenied = status === 401 || status === 403 || (teamId !== undefined && status === 404);
  useEffect(() => {
    if (!scopeDenied) return;
    setDenied(true);
    if (status === 401) expire();
  }, [scopeDenied, status]);
  useEffect(() => {
    if (denied) client.removeQueries({ queryKey: ['activity', accountId, teamId ?? 'instance'] });
  }, [accountId, client, denied, teamId]);

  const hidden = denied || scopeDenied;
  const pages = query.data?.pages;
  const tail = pages?.at(-1);
  const result = hidden ? 'forbidden' as const
    : view.blockedStart || (query.isError && !query.isFetchNextPageError) ? 'failed' as const
    : tail && pages ? { ...tail, data: pages.flatMap((page) => page.data) } : undefined;
  const moreError = query.isFetchNextPageError && !hidden
    ? status === 422 || query.error instanceof InvalidActivityCursor ? 'restart' as const : 'retry' as const
    : undefined;
  const canRequest = () => !hidden && Date.now() >= deadline.current && client.getQueryState(key)?.fetchStatus !== 'fetching';

  return {
    kind: view.kind, result, moreError,
    loadingMore: query.isFetchingNextPage,
    coolingDown: retryAt !== 0,
    changeKind(kind: ActivityKind) {
      if (hidden) return;
      const blockedStart = Date.now() < deadline.current;
      setView((current) => current.kind === kind ? current : { kind, revision: current.revision + 1, blockedStart });
    },
    reload() {
      if (canRequest()) setView((current) => ({ kind: current.kind, revision: current.revision + 1 }));
    },
    loadMore() {
      if (canRequest() && query.hasNextPage && moreError !== 'restart') void query.fetchNextPage({ cancelRefetch: false });
    },
  };
}

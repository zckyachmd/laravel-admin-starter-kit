import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { connectionRetryDelay, retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { auditContinuation, listAuditTrail, type AuditPage } from './audit-trail-api';

class InvalidAuditCursor extends Error {}

export function useAuditTrailQuery(accountId: number, teamId: number | undefined, readOnly: boolean, expireSession: () => void) {
  const client = useQueryClient();
  const expire = useEffectEvent(expireSession);
  const [revision, setRevision] = useState(0);
  const [denied, setDenied] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const deadline = useRef(0);
  const key = ['audit-trail', accountId, teamId ?? 'instance', readOnly, revision] as const;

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

  const query = useInfiniteQuery<AuditPage, Error, InfiniteData<AuditPage, string | null>, typeof key, string | null>({
    queryKey: key,
    enabled: !denied,
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      await Promise.resolve();
      signal.throwIfAborted();
      const { response, data } = await listAuditTrail(signal, teamId, pageParam ?? undefined);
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
      if (!data || !Array.isArray(data.data)) throw new InvalidApiResponse();
      let next: string | undefined;
      try { next = auditContinuation(data, pageParam ?? undefined); }
      catch { throw new InvalidAuditCursor(); }
      if (next && client.getQueryData<InfiniteData<AuditPage, string | null>>(key)?.pageParams.includes(next)) {
        throw new InvalidAuditCursor();
      }
      return data;
    },
    getNextPageParam: (last) => last.has_more ? last.next_cursor : undefined,
  });

  const status = query.error instanceof ApiHttpError ? query.error.status : undefined;
  const deniedByServer = status === 401 || status === 403 || status === 404;
  useEffect(() => {
    if (!deniedByServer) return;
    setDenied(true);
    if (status === 401) expire();
  }, [deniedByServer, status]);
  useEffect(() => {
    if (denied) client.removeQueries({ queryKey: ['audit-trail', accountId, teamId ?? 'instance', readOnly] });
  }, [accountId, client, denied, readOnly, teamId]);

  const hidden = denied || deniedByServer;
  const pages = query.data?.pages;
  const tail = pages?.at(-1);
  const result = hidden ? 'forbidden' as const
    : query.isError && !query.isFetchNextPageError ? 'failed' as const
    : tail && pages ? { ...tail, data: pages.flatMap((page) => page.data) } : undefined;
  const moreError = query.isFetchNextPageError && !hidden
    ? status === 422 || query.error instanceof InvalidAuditCursor ? 'restart' as const : 'retry' as const
    : undefined;
  const canRequest = () => !hidden && Date.now() >= deadline.current && client.getQueryState(key)?.fetchStatus !== 'fetching';

  return {
    result, moreError, loadingMore: query.isFetchingNextPage, coolingDown: retryAt !== 0,
    reload() {
      if (canRequest()) setRevision((current) => current + 1);
    },
    loadMore() {
      if (canRequest() && query.hasNextPage && moreError !== 'restart') void query.fetchNextPage({ cancelRefetch: false });
    },
  };
}

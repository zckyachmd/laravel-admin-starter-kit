import { isPublicEntityId } from '@/lib/public-entity-id';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import { reconcileDirectory } from './use-directory-reconnect';
import { useDirectoryPresenceChannel, useDirectoryPresenceRows } from './use-directory-presence';
import { DirectoryRateLimitError, listUsers, readUser, type UsersPage, type UsersQuery } from '../api/users-api';

const directoryKey = (accountId: string) => ['users', accountId, 'directory'] as const;
const detailKey = (accountId: string, userId: string) => ['users', accountId, 'detail', userId] as const;
const errorStatus = (error: unknown) => error instanceof ApiHttpError ? error.status : undefined;

class StaleDirectoryCursor extends Error {}

function automaticRefreshAllowed(error: unknown) {
  return errorStatus(error) !== 429 && !(error instanceof StaleDirectoryCursor);
}

function blockedRetry(error: unknown): DirectoryRateLimitError | undefined {
  return error instanceof DirectoryRateLimitError && error.retryAt > Date.now() ? error : undefined;
}

function useDirectoryCooldown(error: unknown): boolean {
  const limit = error instanceof DirectoryRateLimitError && error.retryAt > 0 ? error : undefined;
  const [expired, setExpired] = useState<DirectoryRateLimitError>();
  useEffect(() => {
    if (!limit || expired === limit) return;
    const deadline = limit.retryAt;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setExpired(limit);
      else timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(refresh, Math.max(0, Math.min(deadline - Date.now(), 2_147_483_647)));
    return () => clearTimeout(timer);
  }, [limit, expired]);
  return limit !== undefined && limit !== expired;
}

function useExpireOnUnauthorized(error: unknown, expireSession: () => void) {
  const expire = useEffectEvent(expireSession);
  useEffect(() => { if (errorStatus(error) === 401) expire(); }, [error]);
}

export function useUserStatusChanged(accountId: string) {
  const client = useQueryClient();
  return (userId: string) => {
    // A status change may move the row between filters; restart cursor reads from the first page.
    void client.resetQueries({ queryKey: directoryKey(accountId), predicate: (candidate) => automaticRefreshAllowed(candidate.state.error) });
    void client.invalidateQueries({ queryKey: detailKey(accountId, userId), exact: true });
  };
}

export function useUserDirectory(accountId: string, mode: 'page' | 'cursor', filters: UsersQuery, expireSession: () => void, presenceTransport?: RealtimeTransport) {
  const client = useQueryClient();
  const statusChanged = useUserStatusChanged(accountId);
  const { page: pageNumber, q, status, sort, team_id, role, pagination, per_page } = filters;
  const view = useMemo(() => [...directoryKey(accountId), mode, { q, status, sort, team_id, role, pagination, per_page }] as const,
    [accountId, mode, q, status, sort, team_id, role, pagination, per_page]);
  const key = useMemo(() => [...view, pageNumber] as const, [view, pageNumber]);
  const viewId = JSON.stringify(view);
  const query = useInfiniteQuery<UsersPage, Error, InfiniteData<UsersPage, string | null>, typeof key, string | null>({
    queryKey: key,
    placeholderData: (previous, source) => source?.state.status === 'success' && source.queryKey[1] === accountId && source.queryKey[3] === mode ? previous : undefined,
    // An errored query does not restart when its filters become active again.
    enabled: (candidate) => automaticRefreshAllowed(candidate.state.error),
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await listUsers({ ...filters, ...(pageParam ? { cursor: pageParam } : {}) }, signal);
      } catch (error) {
        if (pageParam && errorStatus(error) === 422) throw new StaleDirectoryCursor();
        throw error;
      }
    },
    getNextPageParam: (last, _pages, _param, params) => {
      const next = last.meta.next_cursor;
      return mode === 'cursor' && next && !params.includes(next) ? next : undefined;
    },
  });
  useExpireOnUnauthorized(query.error, expireSession);
  const code = errorStatus(query.error);
  const restartRequired = query.error instanceof StaleDirectoryCursor;
  const coolingDown = useDirectoryCooldown(query.error);
  const page = useMemo(() => {
    const pages = query.data?.pages;
    if (!pages?.length) return undefined;
    if (pages.length === 1) return pages[0];
    const first = pages[0]!;
    const seen = new Set<string>();
    return { ...first, data: pages.flatMap((batch) => batch.data.filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })) };
  }, [query.data]);

  const result = code === 401 || code === 403 ? 'forbidden' as const
    : code === 404 ? 'missing' as const
    : query.isError && !query.isFetchNextPageError && !restartRequired ? 'failed' as const
    : page;
  // Stats and team options describe the same actor’s instance directory, independent of the search.
  // Previous rows only preserve layout; the view disables their actions and ignores their count.
  const meta = typeof result === 'object' ? result.meta : undefined;
  const priorMeta = meta ?? (query.isPending
    ? client.getQueriesData<{ pages: UsersPage[] }>({ queryKey: directoryKey(accountId) })
        .map(([, data]) => data?.pages[0]?.meta).find(Boolean)
    : undefined);

  const { fetchNextPage, hasNextPage, isFetching } = query;
  const reconcile = useCallback(() => reconcileDirectory(client, key), [client, key]);
  const presenceEnabled = useDirectoryPresenceChannel(presenceTransport, priorMeta?.realtime_presence_channel, isFetching,
    () => void client.invalidateQueries({ queryKey: directoryKey(accountId), predicate: (candidate) => automaticRefreshAllowed(candidate.state.error) },
      { cancelRefetch: false }), expireSession, reconcile);
  const presence = useDirectoryPresenceRows(typeof result === 'object' ? result.data : undefined, presenceEnabled);
  const canRequest = useCallback(() => {
    const state = client.getQueryState(key);
    return state?.fetchStatus !== 'fetching' && !blockedRetry(state?.error);
  }, [client, key]);
  const reload = useCallback(() => {
    if (canRequest()) void client.resetQueries({ queryKey: key, exact: true });
  }, [canRequest, client, key]);
  const loadMore = useCallback(() => {
    if (restartRequired) reload();
    else if (hasNextPage && !isFetching && canRequest()) void fetchNextPage({ cancelRefetch: false });
  }, [restartRequired, reload, fetchNextPage, hasNextPage, isFetching, canRequest]);
  return {
    key: JSON.stringify([...directoryKey(accountId), mode]),
    viewId,
    pendingPage: query.isPlaceholderData,
    result,
    priorMeta,
    presence,
    tail: query.isPlaceholderData ? 'pending' as const : query.isFetchingNextPage ? 'loading' as const : restartRequired || query.isFetchNextPageError ? 'failed' as const
      : query.hasNextPage ? 'ready' as const : 'end' as const,
    loadMore,
    restartRequired,
    coolingDown,
    reload,
    statusChanged,
  };
}

export function useUserDetail(accountId: string, id: string, expireSession: () => void) {
  const valid = isPublicEntityId(id);
  const query = useQuery({
    queryKey: detailKey(accountId, id),
    queryFn: ({ signal }) => readUser(id, signal),
    enabled: valid,
  });
  useExpireOnUnauthorized(query.error, expireSession);
  return {
    detail: !valid || query.isError ? 'failed' as const : query.data,
    retry: () => { if (valid) void query.refetch(); },
  };
}

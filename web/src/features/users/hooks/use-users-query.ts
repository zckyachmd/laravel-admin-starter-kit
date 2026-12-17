import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent, useMemo } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import { useDirectoryReconnect } from './use-directory-reconnect';
import { useDirectoryPresenceChannel, useDirectoryPresenceRows } from './use-directory-presence';
import { listUsers, readUser, type UsersPage, type UsersQuery } from '../api/users-api';

const directoryKey = (accountId: number) => ['users', accountId, 'directory'] as const;
const detailKey = (accountId: number, userId: number) => ['users', accountId, 'detail', userId] as const;
const errorStatus = (error: unknown) => error instanceof ApiHttpError ? error.status : undefined;

function useExpireOnUnauthorized(error: unknown, expireSession: () => void) {
  const expire = useEffectEvent(expireSession);
  useEffect(() => { if (errorStatus(error) === 401) expire(); }, [error]);
}

export function useUserStatusChanged(accountId: number) {
  const client = useQueryClient();
  return (userId: number) => {
    // A status change may move the row between filters; restart cursor reads from the first page.
    void client.resetQueries({ queryKey: directoryKey(accountId) });
    void client.invalidateQueries({ queryKey: detailKey(accountId, userId), exact: true });
  };
}

export function useUserDirectory(accountId: number, mode: 'page' | 'cursor', filters: UsersQuery, expireSession: () => void, presenceTransport?: RealtimeTransport) {
  const client = useQueryClient();
  const statusChanged = useUserStatusChanged(accountId);
  const { page: pageNumber, ...criteria } = filters;
  const view = [...directoryKey(accountId), mode, criteria] as const;
  const key = [...view, pageNumber] as const;
  const viewId = JSON.stringify(view);
  const query = useInfiniteQuery<UsersPage, Error, InfiniteData<UsersPage, string | null>, typeof key, string | null>({
    queryKey: key,
    placeholderData: (previous, source) => mode === 'page' && source && JSON.stringify(source.queryKey.slice(0, -1)) === viewId ? previous : undefined,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => listUsers({ ...filters, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    getNextPageParam: (last, _pages, _param, params) => {
      const next = last.meta.next_cursor;
      return mode === 'cursor' && next && !params.includes(next) ? next : undefined;
    },
  });
  useExpireOnUnauthorized(query.error, expireSession);
  const code = errorStatus(query.error);
  const page = useMemo(() => {
    const pages = query.data?.pages;
    if (!pages?.length) return undefined;
    if (pages.length === 1) return pages[0];
    const first = pages[0]!;
    const seen = new Set<number>();
    return { ...first, data: pages.flatMap((batch) => batch.data.filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })) };
  }, [query.data]);

  const result = code === 401 || code === 403 ? 'forbidden' as const
    : code === 404 ? 'missing' as const
    : query.isError && !query.isFetchNextPageError ? 'failed' as const
    : page;
  // Stats and team options describe the same actor’s instance directory, independent of the search.
  // Never borrow a page or toolbar capability from a different key.
  const meta = typeof result === 'object' ? result.meta : undefined;
  const priorMeta = meta ?? (query.isPending
    ? client.getQueriesData<{ pages: UsersPage[] }>({ queryKey: directoryKey(accountId) })
        .map(([, data]) => data?.pages[0]?.meta).find(Boolean)
    : undefined);

  const { fetchNextPage, hasNextPage, isFetching } = query;
  const presenceEnabled = useDirectoryPresenceChannel(presenceTransport, priorMeta?.realtime_presence_channel, isFetching,
    () => void client.invalidateQueries({ queryKey: directoryKey(accountId) }, { cancelRefetch: false }), expireSession);
  useDirectoryReconnect(client, key, presenceEnabled);
  const presence = useDirectoryPresenceRows(typeof result === 'object' ? result.data : undefined, presenceEnabled);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, hasNextPage, isFetching]);
  return {
    key: viewId,
    pendingPage: query.isPlaceholderData,
    result,
    priorMeta,
    presence,
    tail: query.isFetchingNextPage ? 'loading' as const : query.isFetchNextPageError ? 'failed' as const
      : query.hasNextPage ? 'ready' as const : 'end' as const,
    loadMore,
    reload: () => void client.resetQueries({ queryKey: key, exact: true }),
    statusChanged,
  };
}

export function useUserDetail(accountId: number, id: number, expireSession: () => void) {
  const valid = Number.isSafeInteger(id) && id > 0;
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

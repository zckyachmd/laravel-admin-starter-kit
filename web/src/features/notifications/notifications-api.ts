import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { notificationInstallation } from './notification-installation';

export type NotificationFilter = 'all' | 'unread';

export async function readNotifications(signal: AbortSignal, teamId?: string, filter?: NotificationFilter, cursor?: string) {
  const query = filter || cursor ? { filter, cursor } : undefined;
  const { response, data } = teamId === undefined
    ? await api.GET('/api/v1/notifications', { signal, params: { query } })
    : await api.GET('/api/v1/teams/{team}/notifications', { signal, params: { path: { team: teamId }, query } });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function markNotificationRead(id: string, signal: AbortSignal, teamId?: string) {
  const header = await csrfHeaders(signal);
  const { response, data } = teamId === undefined
    ? await api.PATCH('/api/v1/notifications/{notification}/read', { params: { path: { notification: id }, header }, signal })
    : await api.PATCH('/api/v1/teams/{team}/notifications/{notification}/read', {
      params: { path: { team: teamId, notification: id }, header }, signal,
    });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function presentNotifications(notificationIds: string[], signal: AbortSignal, teamId: string | undefined, canPresent: () => boolean) {
  const installation = await notificationInstallation();
  signal.throwIfAborted();
  if (!canPresent()) return;
  const header = await csrfHeaders(signal);
  signal.throwIfAborted();
  if (!canPresent()) return;

  const body = { notification_ids: notificationIds, ...installation };
  const { response, data } = teamId === undefined
    ? await api.POST('/api/v1/notifications/presentation', { params: { header }, signal, body })
    : await api.POST('/api/v1/teams/{team}/notifications/presentation', {
      params: { path: { team: teamId }, header }, signal, body,
    });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  const { data: ids, receipt } = data;
  if (!ids.length) return;
  if (!receipt) throw new InvalidApiResponse();

  return { ids, acknowledge: async () => {
    const confirmation = { ...installation, notification_ids: ids, receipt };
    // Do not tie the ACK to the open pane: the toast may already be painted
    // when a tab closes. keepalive is best effort, not a delivery guarantee.
    if (teamId === undefined) {
      await api.POST('/api/v1/notifications/presentation', { params: { header }, body: confirmation, keepalive: true });
    } else {
      await api.POST('/api/v1/teams/{team}/notifications/presentation', {
        params: { path: { team: teamId }, header }, body: confirmation, keepalive: true,
      });
    }
  } };
}

export type NotificationPage = Awaited<ReturnType<typeof readNotifications>>;

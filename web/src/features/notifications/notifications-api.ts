import { csrfHeaders } from '@/features/auth';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';

export async function readNotifications(signal: AbortSignal, teamId?: number) {
  const { response, data } = teamId === undefined
    ? await api.GET('/api/v1/notifications', { signal })
    : await api.GET('/api/v1/teams/{team}/notifications', { signal, params: { path: { team: teamId } } });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function markNotificationRead(id: string, signal: AbortSignal, teamId?: number) {
  const header = await csrfHeaders(signal);
  const { response, data } = teamId === undefined
    ? await api.PATCH('/api/v1/notifications/{notification}/read', { params: { path: { notification: id }, header }, signal })
    : await api.PATCH('/api/v1/teams/{team}/notifications/{notification}/read', {
      params: { path: { team: teamId, notification: id }, header }, signal,
    });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export type NotificationPage = Awaited<ReturnType<typeof readNotifications>>;

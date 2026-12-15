import { csrfHeaders } from '@/features/auth';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';

export async function readNotifications(signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/notifications', { signal });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function markNotificationRead(id: string, signal: AbortSignal) {
  const header = await csrfHeaders(signal);
  const { response, data } = await api.PATCH('/api/v1/notifications/{notification}/read', {
    params: { path: { notification: id }, header }, signal,
  });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export type NotificationPage = Awaited<ReturnType<typeof readNotifications>>;

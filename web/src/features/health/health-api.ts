import { api } from '../../lib/api/client';

export async function readHealth(signal?: AbortSignal): Promise<boolean> {
  const { response, data } = await api.GET('/api/v1/health', { signal, cache: 'no-store', credentials: 'omit' });
  return response.ok && data?.data?.status === 'ok';
}

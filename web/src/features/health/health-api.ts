import { api } from '../../shared/api/client';

export async function readHealth(signal?: AbortSignal): Promise<boolean> {
  const { response, data } = await api.GET('/api/v1/health', { signal });
  return response.ok && data?.data.status === 'ok';
}

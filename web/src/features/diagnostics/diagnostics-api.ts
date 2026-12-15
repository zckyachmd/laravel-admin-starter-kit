import { ApiHttpError } from '@/lib/api/errors';
import { api } from '../../lib/api/client';

export async function readDiagnostics(signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/diagnostics', { signal });
  if (response.status !== 200 || data?.data?.application !== 'ok' || data.data.database !== 'not_checked') {
    throw new ApiHttpError(response.status);
  }
  return data.data;
}

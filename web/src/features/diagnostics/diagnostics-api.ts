import { api } from '../../shared/api/client';
import { IdentityError } from '../auth/auth-api';

export async function readDiagnostics(signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/admin/diagnostics', { signal });
  if (response.status !== 200 || data?.data?.application !== 'ok' || data.data.database !== 'not_checked') {
    throw new IdentityError(response.status);
  }
  return data.data;
}

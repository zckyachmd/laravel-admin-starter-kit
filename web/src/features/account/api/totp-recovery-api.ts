import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '../../../lib/api/client';

export async function rotateTotpRecoveryCodes(password: string, code: string, signal: AbortSignal) {
  const { response, data } = await api.POST('/api/v1/account/totp-recovery-codes', {
    body: { password, code }, params: { header: await csrfHeaders(signal) }, signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data.codes;
}

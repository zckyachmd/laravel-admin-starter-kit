import { csrfHeaders, IdentityError } from '../../auth';
import { api } from '../../../lib/api/client';

export async function rotateTotpRecoveryCodes(password: string, code: string, signal: AbortSignal) {
  const { response, data } = await api.POST('/api/v1/account/totp-recovery-codes', {
    body: { password, code }, headers: await csrfHeaders(signal), signal,
  });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data.data.codes;
}

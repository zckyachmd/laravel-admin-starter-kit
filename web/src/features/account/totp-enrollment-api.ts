import { csrfHeaders, IdentityError } from '../auth/auth-api';
import { api } from '../../shared/api/client';

export async function startTotpEnrollment(password: string) {
  const { response, data } = await api.POST('/api/v1/account/totp-enrollment', {
    body: { password }, headers: await csrfHeaders(),
  });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data.data;
}

export async function confirmTotpEnrollment(code: string) {
  const { response } = await api.POST('/api/v1/account/totp-enrollment/confirm', {
    body: { code }, headers: await csrfHeaders(),
  });
  if (response.status !== 204) throw new IdentityError(response.status);
}

export async function cancelTotpEnrollment() {
  const { response } = await api.DELETE('/api/v1/account/totp-enrollment', { headers: await csrfHeaders() });
  if (response.status !== 204) throw new IdentityError(response.status);
}

import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '../../../lib/api/client';

export async function startTotpEnrollment(password: string) {
  const { response, data } = await api.POST('/api/v1/account/totp-enrollment', {
    body: { password }, params: { header: await csrfHeaders() },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function confirmTotpEnrollment(code: string) {
  const { response } = await api.POST('/api/v1/account/totp-enrollment/confirm', {
    body: { code }, params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

export async function cancelTotpEnrollment() {
  const { response } = await api.DELETE('/api/v1/account/totp-enrollment', { params: { header: await csrfHeaders() } });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

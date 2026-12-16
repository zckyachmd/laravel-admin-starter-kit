import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';

export async function startTotpEnrollment(password: string, signal?: AbortSignal) {
  const { response, data } = await api.POST('/api/v1/account/totp-enrollment', {
    body: { password }, params: { header: await csrfHeaders(signal) }, signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data?.data.enrollment_id || !data.data.secret) throw new InvalidApiResponse();
  return data.data;
}

export async function verifyTotpEnrollment(enrollmentId: string, code: string, signal?: AbortSignal) {
  const { response, data } = await api.POST('/api/v1/account/totp-enrollment/verify', {
    body: { enrollment_id: enrollmentId, code }, params: { header: await csrfHeaders(signal) }, signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data?.data.codes.length) throw new InvalidApiResponse();
  return data.data.codes;
}

export async function confirmTotpEnrollment(enrollmentId: string, signal?: AbortSignal) {
  const { response } = await api.POST('/api/v1/account/totp-enrollment/confirm', {
    body: { enrollment_id: enrollmentId, backup_codes_saved: true }, params: { header: await csrfHeaders(signal) }, signal,
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

export async function cancelTotpEnrollment(enrollmentId: string) {
  const { response } = await api.DELETE('/api/v1/account/totp-enrollment', {
    body: { enrollment_id: enrollmentId }, params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

export async function disableTotp(password: string) {
  const { response } = await api.DELETE('/api/v1/account/totp', {
    body: { password }, params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

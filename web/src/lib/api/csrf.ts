import { api } from './client';
import { ApiHttpError } from './errors';

export function csrfCookieHeaders() {
  const cookie = document.cookie.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('XSRF-TOKEN='));
  try {
    const token = decodeURIComponent(cookie?.slice('XSRF-TOKEN='.length) ?? '');
    if (token) return { 'X-XSRF-TOKEN': token };
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  return undefined;
}

export async function csrfHeaders(signal?: AbortSignal) {
  const { response } = await (signal
    ? api.GET('/api/v1/auth/csrf', { signal })
    : api.GET('/api/v1/auth/csrf'));
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));

  const headers = csrfCookieHeaders();
  if (!headers) throw new ApiHttpError(419);
  return headers;
}

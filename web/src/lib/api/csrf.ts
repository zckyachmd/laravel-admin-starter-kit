import { api } from './client';
import { ApiHttpError } from './errors';

export async function csrfHeaders(signal?: AbortSignal) {
  const { response } = await (signal
    ? api.GET('/api/v1/auth/csrf', { signal })
    : api.GET('/api/v1/auth/csrf'));
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));

  const cookie = document.cookie.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('XSRF-TOKEN='));
  try {
    const token = decodeURIComponent(cookie?.slice('XSRF-TOKEN='.length) ?? '');
    if (token) return { 'X-XSRF-TOKEN': token };
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  throw new ApiHttpError(419);
}

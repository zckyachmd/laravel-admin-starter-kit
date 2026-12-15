import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations, paths } from '../../../lib/api/generated/v1';
import { csrfHeaders, readSession } from '../../auth';

const previewEndpoint = '/api/v1/users/import/preview' satisfies keyof paths;
type Preview = operations['previewPortalUserImport']['responses'][200]['content']['application/json'];
const applyEndpoint = '/api/v1/users/import/apply' satisfies keyof paths;
export type ImportOutcome = operations['applyPortalUserImport']['responses'][200]['content']['application/json'];
type FileError = operations['applyPortalUserImport']['responses'][422]['content']['application/json'];
export type PreviewRow = Preview['data'][number];

export class UserImportFileError extends Error {}

export async function previewUserImport(file: File, signal: AbortSignal): Promise<PreviewRow[]> {
  const preview = await upload<Preview>(previewEndpoint, file, signal);
  if (!Array.isArray(preview?.data)) throw new InvalidApiResponse();
  return preview.data;
}

export async function applyUserImport(file: File, signal: AbortSignal): Promise<ImportOutcome> {
  return upload<ImportOutcome>(applyEndpoint, file, signal);
}

async function upload<T>(endpoint: typeof previewEndpoint | typeof applyEndpoint, file: File, signal: AbortSignal): Promise<T> {
  const body = new FormData();
  body.append('file', file);
  if (endpoint === applyEndpoint) body.append('confirmation', 'create-only');
  const response = await fetch(endpoint, {
    body,
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...await csrfHeaders(signal) },
    signal,
  });

  if (response.status === 422) {
    const error = await response.json() as FileError;
    const message = error.errors?.file?.[0] ?? error.errors?.confirmation?.[0];
    if (typeof message === 'string') throw new UserImportFileError(message);
  }
  if (response.status === 419 && await readSession(signal) === null) throw new ApiHttpError(401);
  if (response.status !== 200) throw new ApiHttpError(response.status);

  return await response.json() as T;
}

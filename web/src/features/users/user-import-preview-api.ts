import type { operations, paths } from '../../shared/api/generated/v1';
import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';

const endpoint = '/api/v1/admin/users/import/preview' satisfies keyof paths;
type Preview = operations['previewAdminUserImport']['responses'][200]['content']['application/json'];
type FileError = operations['previewAdminUserImport']['responses'][422]['content']['application/json'];
export type PreviewRow = Preview['data'][number];

export class UserImportFileError extends Error {}

export async function previewUserImport(file: File, signal: AbortSignal): Promise<PreviewRow[]> {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch(endpoint, {
    body,
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...await csrfHeaders(signal) },
    signal,
  });

  if (response.status === 422) {
    const error = await response.json() as FileError;
    const message = error.errors?.file?.[0];
    if (typeof message === 'string') throw new UserImportFileError(message);
  }
  if (response.status === 419 && await readSession(signal) === null) throw new IdentityError(401);
  if (response.status !== 200) throw new IdentityError(response.status);

  const preview = await response.json() as Preview;
  if (!Array.isArray(preview.data)) throw new IdentityError(response.status);
  return preview.data;
}

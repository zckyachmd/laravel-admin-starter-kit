import { api } from '@/lib/api/client';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';
import type { UsersQuery } from './users-api';

type ExportPayload = operations['createUserDirectoryExport']['requestBody']['content']['application/json'];
export type UserExportColumn = NonNullable<ExportPayload['columns']>[number];
export type UserExportFormat = NonNullable<ExportPayload['format']>;
export type UserExportFilters = Pick<UsersQuery, 'q' | 'status' | 'team_id' | 'role' | 'sort'>;

export async function requestDirectoryExport(
  { q, status, team_id, role, sort }: UserExportFilters,
  format: UserExportFormat,
  locale: NonNullable<ExportPayload['locale']>,
  accountId: number,
  signal: AbortSignal,
  columns?: UserExportColumn[],
) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  signal.throwIfAborted();
  const { response, data } = await api.POST('/api/v1/users/exports', {
    params: { header }, body: { q, status, team_id, role, sort, format, locale, ...(columns ? { columns } : {}) }, signal,
  });
  if (response.status !== 202) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const csv = 'text/csv';

export async function downloadDirectoryExport(id: string, signal?: AbortSignal) {
  const response = await fetchWithApiTelemetry('/api/v1/users/exports/' + encodeURIComponent(id) + '/download', {
    signal, credentials: 'same-origin', redirect: 'error',
    headers: { Accept: csv + ', ' + xlsx + ', application/json' },
  });
  if (!response.ok) throw new ApiHttpError(response.status);
  const contentType = response.headers.get('Content-Type')?.toLowerCase().split(';')[0]?.trim();
  if (contentType !== csv && contentType !== xlsx) throw new InvalidApiResponse();
  const extension = contentType === csv ? 'csv' : 'xlsx';
  const file = await response.blob();
  if (signal?.aborted) return;
  const filename = response.headers.get('Content-Disposition')?.match(/filename="?([a-z0-9_-]+\.(?:csv|xlsx))"?(?:;|$)/i)?.[1];
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename?.toLowerCase().endsWith('.' + extension) ? filename : 'users.' + extension;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

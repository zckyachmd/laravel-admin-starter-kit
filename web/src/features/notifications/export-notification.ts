import { toast } from 'sonner';
import { downloadDirectoryExport } from '@/features/users/api/users-exports-api';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { userExportsCopy } from '@/locales/user-exports';
import type { NotificationPage } from './notifications-api';

type Notification = NotificationPage['data'][number];

export function exportNotification(item: Notification | undefined, locale: Locale, timeZone?: string) {
  if (!item || (item.type !== 'user_directory_export_ready' && item.type !== 'user_directory_export_failed')) return;
  const copy = userExportsCopy[locale];
  if (item.type === 'user_directory_export_failed') {
    return {
      title: copy.failed,
      detail: item.failure && item.failure !== 'failed' ? copy[item.failure] : undefined,
      downloadable: false,
    };
  }
  const expires = item.expires_at ? Date.parse(item.expires_at) : NaN;
  const downloadable = Number.isFinite(expires) && expires > Date.now();
  const remaining = downloadable ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone }).format(expires) : undefined;
  const format = item.format === 'csv' || item.format === 'xlsx' ? ' · ' + item.format.toUpperCase() : '';
  return { title: downloadable ? copy.ready + format : copy.expired + format, detail: remaining ? copy.expires(remaining) : undefined, downloadable };
}

export async function downloadFromNotification(id: string, locale: Locale, signal?: AbortSignal) {
  try {
    await downloadDirectoryExport(id, signal);
  } catch (error) {
    if (signal?.aborted) return;
    const copy = userExportsCopy[locale];
    const status = error instanceof ApiHttpError ? error.status : undefined;
    toast.error(status === 404 || status === 410 ? copy.expired : copy.downloadFailed);
  }
}

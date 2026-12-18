import { expect, test, vi } from 'vitest';
import { exportNotification } from '@/features/notifications/export-notification';
import type { NotificationPage } from '@/features/notifications/notifications-api';

type Notice = NotificationPage['data'][number];
const entry = { id: 'fixture', created_at: '2026-12-17T00:00:00Z', read_at: null };

test('shows the ready export, marks expired records, and omits unavailable actions', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-17T00:05:00Z'));
    const notice = { ...entry, type: 'user_directory_export_ready', expires_at: '2026-12-18T00:00:00Z' } satisfies Notice;
    expect(exportNotification(notice, 'id', 'Asia/Jakarta')).toEqual({
      title: 'Ekspor pengguna siap', detail: expect.stringMatching(/^Tersedia sampai /), downloadable: true,
    });
    vi.setSystemTime(new Date(notice.expires_at));
    expect(exportNotification(notice, 'id')).toEqual({ title: 'File ekspor sudah tidak tersedia', detail: undefined, downloadable: false });
    expect(exportNotification({ ...entry, type: 'portal_access_request_submitted' }, 'en')).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test('failure notification presents a safe localized reason and no download', () => {
  expect(exportNotification({ ...entry, type: 'user_directory_export_failed', failure: 'limit' }, 'id')).toEqual({
    title: 'Ekspor pengguna gagal disiapkan', detail: 'Persempit filter hingga paling banyak 1.000 hasil.', downloadable: false,
  });
});

test('ready notifications distinguish CSV and XLSX', () => {
  const notice = { ...entry, type: 'user_directory_export_ready' as const, expires_at: new Date(Date.now() + 60000).toISOString() };
  expect(exportNotification({ ...notice, format: 'csv' }, 'en')?.title).toBe('User export ready · CSV');
  expect(exportNotification({ ...notice, format: 'xlsx' }, 'id')?.title).toBe('Ekspor pengguna siap · XLSX');
  expect(exportNotification(notice, 'en')?.title).toBe('User export ready');
});

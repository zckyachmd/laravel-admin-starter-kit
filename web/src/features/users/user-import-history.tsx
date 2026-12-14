import { useEffect, useEffectEvent, useState } from 'react';
import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import type { AuthLocale } from '../auth/auth-copy';

type Batch = operations['listAdminUserImportHistory']['responses'][200]['content']['application/json']['data'][number];
const labels = {
  en: { title: 'Import history', pending: 'Loading import history…', none: 'No import batches yet.', failed: 'Could not load import history.',
    retry: 'Reload history', batch: 'Batch', date: 'Time', created: 'Created', skipped: 'Skipped', rejected: 'Rejected' },
  id: { title: 'Riwayat impor', pending: 'Memuat riwayat impor…', none: 'Belum ada riwayat impor.', failed: 'Riwayat impor tidak dapat dimuat.',
    retry: 'Muat ulang riwayat', batch: 'Batch', date: 'Waktu', created: 'Dibuat', skipped: 'Dilewati', rejected: 'Ditolak' },
};

export function UserImportHistory({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = labels[locale];
  const [open, setOpen] = useState(false);

  return (
    <details className="mt-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="admin-secondary cursor-pointer">{t.title}</summary>
      {open && <UserImportHistoryList locale={locale} expireSession={expireSession} />}
    </details>
  );
}

function UserImportHistoryList({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = labels[locale];
  const [result, setResult] = useState<Batch[] | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/admin/users/import/history', { signal: controller.signal }).then(({ data, response }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      else setResult(data?.data ?? 'failed');
    }).catch(() => { if (!controller.signal.aborted) setResult('failed'); });
    return () => controller.abort();
  }, [attempt]);

  if (!result) return <p role="status" className="mt-3">{t.pending}</p>;
  if (result === 'failed') return (
    <div className="mt-3">
      <p role="alert">{t.failed}</p>
      <button type="button" className="admin-secondary" onClick={() => { setResult(undefined); setAttempt(attempt + 1); }}>{t.retry}</button>
    </div>
  );
  if (!result.length) return <p role="status" className="mt-3">{t.none}</p>;

  return (
    <div className="mt-3 overflow-x-auto" role="region" aria-label={t.title} tabIndex={0}>
      <table className="w-full min-w-[26rem] text-left" aria-label={t.title}>
        <thead><tr>{[t.batch, t.date, t.created, t.skipped, t.rejected].map((label) =>
          <th key={label} className="p-2" scope="col">{label}</th>)}</tr></thead>
        <tbody>{result.map((batch) => {
          const time = batch.created_at.includes('T') ? batch.created_at : batch.created_at.replace(' ', 'T') + 'Z';
          const timestamp = Date.parse(time);
          return (
            <tr key={batch.id} className="border-t border-[var(--line)]">
              <th scope="row" className="p-2">#{batch.id}</th>
              <td className="p-2">{Number.isFinite(timestamp) ? <time dateTime={time}>{date.format(timestamp)}</time> : '–'}</td>
              <td className="p-2">{batch.created}</td>
              <td className="p-2">{batch.skipped}</td>
              <td className="p-2">{batch.rejected}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

import { ApiHttpError } from '@/lib/api/errors';
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { listStatusHistory, type StatusHistoryPage } from '../api/users-api';

export const statusHistoryLabel = { en: 'Status history', id: 'Riwayat status' };

const copy = {
  en: {
    loading: 'Loading status history…', empty: 'No status changes recorded.',
    failed: 'We couldn’t load status history.', missing: 'This user no longer exists.',
    retry: 'Try again', close: 'Close history', when: 'Date and time', actor: 'Changed by',
    unknownActor: 'Unavailable', before: 'Before', after: 'After', active: 'Active', inactive: 'Inactive',
    pages: 'Status history pages', previous: 'Previous', next: 'Next',
    page: (current: string, last: string) => `Page ${current} of ${last}`,
  },
  id: {
    loading: 'Memuat riwayat status…', empty: 'Belum ada perubahan status yang tercatat.',
    failed: 'Riwayat status tidak dapat dimuat.', missing: 'Pengguna ini sudah tidak ada.',
    retry: 'Coba lagi', close: 'Tutup riwayat', when: 'Tanggal dan waktu', actor: 'Diubah oleh',
    unknownActor: 'Tidak tersedia', before: 'Sebelum', after: 'Sesudah', active: 'Aktif', inactive: 'Nonaktif',
    pages: 'Halaman riwayat status', previous: 'Sebelumnya', next: 'Berikutnya',
    page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
  },
};

export function StatusHistory({ id, user, locale, expireSession, close }: {
  id: string; user: { id: number; name: string }; locale: Locale; expireSession: () => void; close: () => void;
}) {
  const t = copy[locale];
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<StatusHistoryPage | 'failed' | 'forbidden' | 'missing'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const expire = useEffectEvent(expireSession);
  const userId = user.id;

  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const controller = new AbortController();
    listStatusHistory(userId, page, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expire();
      else setResult(status === 403 ? 'forbidden' : status === 404 ? 'missing' : 'failed');
    });
    return () => controller.abort();
  }, [userId, page, attempt]);

  function load(nextPage: number) {
    heading.current?.focus();
    setResult(undefined);
    setPage(nextPage);
    if (nextPage === page) setAttempt((value) => value + 1);
  }

  const dateTime = new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  const number = new Intl.NumberFormat(locale);
  const meta = typeof result === 'object' ? result.meta : undefined;
  return (
    <section id={id} className="mt-6 border-t border-[var(--line)] pt-4" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="font-semibold" ref={heading} tabIndex={-1}>
          {statusHistoryLabel[locale]} · {user.name}
        </h2>
        <button className="portal-secondary" type="button" onClick={close}>{t.close}</button>
      </div>
      <p className="mt-2" role="status">
        {result === undefined ? t.loading : meta && (
          meta.total === 0 ? t.empty : t.page(number.format(meta.current_page), number.format(meta.last_page))
        )}
      </p>
      {typeof result === 'string' && (
        <div className="mt-2">
          <p className="portal-error" role="alert">{result === 'forbidden' ? authCopy[locale].forbidden : t[result]}</p>
          {result === 'failed' && (
            <button className="portal-secondary mt-2" type="button" onClick={() => load(page)}>{t.retry}</button>
          )}
        </div>
      )}
      {typeof result === 'object' && result.data.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left" aria-labelledby={`${id}-title`}>
            <thead><tr>
              <th scope="col" className="pb-2 pr-2">{t.when}</th>
              <th scope="col" className="pb-2 pr-2">{t.actor}</th>
              <th scope="col" className="pb-2 pr-2">{t.before}</th>
              <th scope="col" className="pb-2">{t.after}</th>
            </tr></thead>
            <tbody>
              {result.data.map((entry) => (
                <tr key={entry.id} className="border-t border-[var(--line)] align-top">
                  <td className="py-3 pr-2"><time dateTime={entry.occurred_at}>{dateTime.format(new Date(entry.occurred_at))}</time></td>
                  <td className="py-3 pr-2">{entry.actor_name ?? t.unknownActor}</td>
                  <td className="py-3 pr-2">{entry.old_is_disabled ? t.inactive : t.active}</td>
                  <td className="py-3">{entry.new_is_disabled ? t.inactive : t.active}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta && (meta.last_page > 1 || meta.current_page > 1) && (
        <nav className="mt-3 flex flex-wrap gap-2" aria-label={t.pages}>
          <button className="portal-secondary" type="button" disabled={meta.current_page <= 1}
            onClick={() => load(Math.min(meta.current_page - 1, meta.last_page))}>{t.previous}</button>
          <button className="portal-secondary" type="button" disabled={meta.current_page >= meta.last_page}
            onClick={() => load(meta.current_page + 1)}>{t.next}</button>
        </nav>
      )}
    </section>
  );
}

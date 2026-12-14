import { useEffect, useEffectEvent, useId, useState } from 'react';
import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import type { AuthLocale } from '../auth/auth-copy';

type Activity = operations['listPortalActivity']['responses'][200]['content']['application/json'];

const copy = {
  en: {
    title: 'Recent admin activity', description: 'Latest 50 supported events. Account details and changed values are not shown.',
    actor: 'Actor', event: 'Activity', time: 'Time', account: 'Account',
    display_name_changed: 'Updated display name', user_activated: 'Activated a user', user_deactivated: 'Deactivated a user',
    loading: 'Loading activity…', empty: 'No activity to show.', failed: 'Could not load activity.', retry: 'Try again',
    limited: 'Older events are not shown in this overview.',
  },
  id: {
    title: 'Aktivitas admin terbaru', description: 'Maksimal 50 aktivitas terakhir yang didukung. Rincian akun dan nilai yang berubah tidak ditampilkan.',
    actor: 'Pelaku', event: 'Aktivitas', time: 'Waktu', account: 'Akun',
    display_name_changed: 'Memperbarui nama tampilan', user_activated: 'Mengaktifkan pengguna', user_deactivated: 'Menonaktifkan pengguna',
    loading: 'Memuat aktivitas…', empty: 'Belum ada aktivitas.', failed: 'Aktivitas tidak dapat dimuat.', retry: 'Coba lagi',
    limited: 'Aktivitas yang lebih lama tidak ditampilkan di ringkasan ini.',
  },
};

export function PortalActivity({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = copy[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4">
      <button type="button" className="portal-secondary" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>{t.title}</button>
      <div id={id} hidden={!open}>
        {open && <PortalActivityContent locale={locale} expireSession={expireSession} />}
      </div>
    </div>
  );
}

function PortalActivityContent({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = copy[locale];
  const [result, setResult] = useState<Activity | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);
  const timestamp = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/activity', { signal: controller.signal }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      else setResult(data ?? 'failed');
    }).catch(() => {
      if (!controller.signal.aborted) setResult('failed');
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="portal-panel mt-4" aria-label={t.title}>
      <p className="text-sm text-[var(--muted)]">{t.description}</p>
      {!result && <p role="status">{t.loading}</p>}
      {result === 'failed' ? (
        <div className="mt-2">
          <p className="portal-error" role="alert">{t.failed}</p>
          <button className="portal-secondary mt-2" type="button" onClick={() => {
            setResult(undefined);
            setAttempt((current) => current + 1);
          }}>{t.retry}</button>
        </div>
      ) : result && (result.data.length === 0 ? <p className="mt-2" role="status">{t.empty}</p> : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-72 text-left" aria-label={t.title}>
              <thead><tr>
                <th className="pb-2 pr-2" scope="col">{t.event}</th>
                <th className="pb-2 pr-2" scope="col">{t.actor}</th>
                <th className="pb-2" scope="col">{t.time}</th>
              </tr></thead>
              <tbody>{result.data.map((item, index) => (
                <tr key={index} className="border-t border-[var(--line)] align-top">
                  <th scope="row" className="py-2 pr-2 font-medium">{t[item.event]}</th>
                  <td className="py-2 pr-2">{t.account} #{item.actor_id}</td>
                  <td className="py-2"><time dateTime={item.occurred_at}>{timestamp.format(new Date(item.occurred_at))}</time></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {result.has_more && <p className="mt-2 text-sm text-[var(--muted)]">{t.limited}</p>}
        </>
      ))}
    </section>
  );
}

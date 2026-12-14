import { useEffectEvent, useLayoutEffect, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { IdentityError } from '../auth/auth-api';
import { authCopy, type AuthLocale } from '../auth/auth-copy';
import { listUsers, maxPage, maxSearchLength, usersQuery, type UsersPage } from './users-api';

const copy = {
  en: {
    title: 'User Directory', search: 'Search by name or email', status: 'Status', all: 'All statuses',
    apply: 'Apply filters', name: 'Name', email: 'Email', role: 'Role', admin: 'Admin', member: 'Member',
    active: 'Active', disabled: 'Disabled', loading: 'Loading users…', empty: 'No users found.',
    failed: 'We couldn’t load the user directory.', retry: 'Try again', pages: 'User directory pages',
    previous: 'Previous', next: 'Next', page: (current: string, last: string) => `Page ${current} of ${last}`,
  },
  id: {
    title: 'Daftar Pengguna', search: 'Cari berdasarkan nama atau email', status: 'Status', all: 'Semua status',
    apply: 'Terapkan filter', name: 'Nama', email: 'Email', role: 'Peran', admin: 'Admin', member: 'Anggota',
    active: 'Aktif', disabled: 'Nonaktif', loading: 'Memuat pengguna…', empty: 'Tidak ada pengguna yang ditemukan.',
    failed: 'Daftar pengguna tidak dapat dimuat.', retry: 'Coba lagi', pages: 'Halaman daftar pengguna',
    previous: 'Sebelumnya', next: 'Berikutnya', page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
  },
};

export const usersTitle = { en: copy.en.title, id: copy.id.title };

export function UsersDirectory({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = copy[locale];
  const [search, setSearch] = useSearchParams();
  const { key } = useLocation();
  const { q, status, page } = usersQuery(search);

  function navigate(next: Partial<ReturnType<typeof usersQuery>>) {
    const params = new URLSearchParams(search);
    for (const [name, value] of Object.entries(next)) {
      if (value === undefined || (name === 'page' && value === 1)) params.delete(name);
      else params.set(name, String(value));
    }
    if (params.toString() !== search.toString()) setSearch(params);
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const filters = usersQuery(new URLSearchParams({
      q: String(fields.get('q') ?? ''),
      status: String(fields.get('status') ?? ''),
    }));
    navigate(filters);
  }

  return (
    <>
      <h1 className="admin-title">{t.title}</h1>
      <section className="admin-panel mt-6">
        <form key={key} className="flex flex-wrap items-end gap-4" role="search" aria-label={t.title} onSubmit={apply}>
          <label className="admin-field min-w-0 flex-1 basis-56">
            <span>{t.search}</span>
            <input className="admin-input" name="q" type="search" defaultValue={q ?? ''} maxLength={maxSearchLength} />
          </label>
          <label className="admin-field">
            <span>{t.status}</span>
            <select className="admin-input bg-[var(--panel)]" name="status" defaultValue={status ?? ''}>
              <option value="">{t.all}</option>
              <option value="active">{t.active}</option>
              <option value="disabled">{t.disabled}</option>
            </select>
          </label>
          <button className="admin-button" type="submit">{t.apply}</button>
        </form>
        <DirectoryResults key={JSON.stringify([q, status, page])} locale={locale} q={q} status={status} page={page}
          expireSession={expireSession} setPage={(page) => navigate({ page })} />
      </section>
    </>
  );
}

function DirectoryResults({ locale, q, status, page, expireSession, setPage }: ReturnType<typeof usersQuery> & {
  locale: AuthLocale; expireSession: () => void; setPage: (page: number) => void;
}) {
  const t = copy[locale];
  const [result, setResult] = useState<UsersPage | 'failed' | 'forbidden'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);

  // Cancel at commit so a superseded request cannot expire the current view.
  useLayoutEffect(() => {
    const controller = new AbortController();
    listUsers({ q, status, page }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const code = error instanceof IdentityError ? error.status : undefined;
      if (code === 401) expire();
      else setResult(code === 403 ? 'forbidden' : 'failed');
    });
    return () => controller.abort();
  }, [q, status, page, attempt]);

  if (typeof result === 'string') return (
    <>
      <p className="admin-error" role="alert">{result === 'forbidden' ? authCopy[locale].forbidden : t.failed}</p>
      {result === 'failed' && <button className="admin-secondary mt-3" type="button" onClick={() => {
        setResult(undefined);
        setAttempt((value) => value + 1);
      }}>{t.retry}</button>}
    </>
  );

  const current = result?.meta.current_page ?? page;
  const last = Math.min(result?.meta.last_page ?? 1, maxPage);
  const number = new Intl.NumberFormat(locale);
  return (
    <>
      <p role="status">{!result ? t.loading : result.data.length === 0 ? t.empty : t.page(number.format(current), number.format(last))}</p>
      {!!result?.data.length && (
        <table className="mt-3 w-full table-fixed text-left" aria-label={t.title}>
          <thead><tr>
            <th scope="col" className="w-1/4 pb-2 pr-2">{t.name}</th>
            <th scope="col" className="w-1/3 pb-2 pr-2">{t.email}</th>
            <th scope="col" className="pb-2 pr-2">{t.role}</th>
            <th scope="col" className="pb-2">{t.status}</th>
          </tr></thead>
          <tbody>
            {result.data.map((user) => (
              <tr key={user.id} className="border-t border-[var(--line)] align-top">
                <th scope="row" className="py-3 pr-2 font-semibold">{user.name}</th>
                <td className="py-3 pr-2">{user.email}</td>
                <td className="py-3 pr-2">{user.is_admin ? t.admin : t.member}</td>
                <td className="py-3">{user.is_disabled ? t.disabled : t.active}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result && (last > 1 || current > 1) && (
        <nav className="mt-3 flex flex-wrap gap-2" aria-label={t.pages}>
          <button className="admin-secondary" type="button" disabled={current <= 1}
            onClick={() => setPage(Math.min(current - 1, last))}>{t.previous}</button>
          <button className="admin-secondary" type="button" disabled={current >= last}
            onClick={() => setPage(current + 1)}>{t.next}</button>
        </nav>
      )}
    </>
  );
}

import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { InlineConfirmation } from '../../../components/ui/inline-confirmation';
import { UserInvitationActions } from '../../invitations';
import { IdentityError, authCopy, type AuthLocale } from '../../auth';
import { StatusHistory, statusHistoryLabel } from '../components/status-history';
import { UserImportHistory } from '../components/user-import-history';
import { UserImportPreview } from '../components/user-import-preview';
import { AccessCatalog } from '../components/access-catalog';
import { PortalActivity } from '../components/portal-activity';
import { roleAssignmentLabel, RoleAssignmentDialog } from '../components/role-assignment';
import { downloadUsersExport, listUsers, maxPage, maxSearchLength, updateUserStatus, usersQuery, type UsersPage } from '../api/users-api';

const copy = {
  en: {
    title: 'User Directory', search: 'Search by name or email', status: 'Status', all: 'All statuses',
    export: 'Export CSV', exporting: 'Preparing CSV…', exportFailed: 'CSV could not be downloaded.',
    exportLimit: 'Too many users. Narrow the filters before exporting.',
    apply: 'Apply filters', name: 'Name', email: 'Email', role: 'Role', admin: 'Admin', member: 'Member',
    active: 'Active', disabled: 'Disabled', loading: 'Loading users…', empty: 'No users found.',
    failed: 'We couldn’t load the user directory.', retry: 'Try again', pages: 'User directory pages',
    activate: 'Activate', deactivate: 'Deactivate', cancel: 'Cancel', confirm: 'Confirm',
    confirmActivate: (name: string) => `Activate ${name}?`,
    confirmDeactivate: (name: string) => `Deactivate ${name}? This will end all their active sessions.`,
    saving: 'Updating account status…', saved: 'Account status updated.', reload: 'Reload users',
    protected: 'Administrator accounts are protected. Reload the directory to see the current account details.',
    unavailable: 'Changing account status requires database sessions on the application connection.',
    updateFailed: 'We couldn’t confirm the status change. Try again or reload the directory.',
    previous: 'Previous', next: 'Next', page: (current: string, last: string) => `Page ${current} of ${last}`,
  },
  id: {
    title: 'Daftar Pengguna', search: 'Cari berdasarkan nama atau email', status: 'Status', all: 'Semua status',
    export: 'Ekspor CSV', exporting: 'Menyiapkan CSV…', exportFailed: 'CSV tidak dapat diunduh.',
    exportLimit: 'Terlalu banyak pengguna. Persempit filter sebelum mengekspor.',
    apply: 'Terapkan filter', name: 'Nama', email: 'Email', role: 'Peran', admin: 'Admin', member: 'Anggota',
    active: 'Aktif', disabled: 'Nonaktif', loading: 'Memuat pengguna…', empty: 'Tidak ada pengguna yang ditemukan.',
    failed: 'Daftar pengguna tidak dapat dimuat.', retry: 'Coba lagi', pages: 'Halaman daftar pengguna',
    activate: 'Aktifkan', deactivate: 'Nonaktifkan', cancel: 'Batal', confirm: 'Konfirmasi',
    confirmActivate: (name: string) => `Aktifkan ${name}?`,
    confirmDeactivate: (name: string) => `Nonaktifkan ${name}? Semua sesi aktif pengguna ini akan berakhir.`,
    saving: 'Memperbarui status akun…', saved: 'Status akun diperbarui.', reload: 'Muat ulang pengguna',
    protected: 'Akun administrator dilindungi. Muat ulang daftar untuk melihat detail akun terkini.',
    unavailable: 'Perubahan status akun memerlukan penyimpanan sesi di database pada koneksi aplikasi.',
    updateFailed: 'Perubahan status belum dapat dipastikan. Coba lagi atau muat ulang daftar.',
    previous: 'Sebelumnya', next: 'Berikutnya', page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
  },
};

type User = UsersPage['data'][number];
type Feedback = 'saved' | 'protected' | 'unavailable' | 'updateFailed';

export const usersTitle = { en: copy.en.title, id: copy.id.title };

export function UsersDirectory({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = copy[locale];
  const [search, setSearch] = useSearchParams();
  const { key } = useLocation();
  const { q, status, page } = usersQuery(search);
  const title = useRef<HTMLHeadingElement>(null);
  const writing = useRef(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>();

  async function changeStatus(user: User) {
    if (writing.current || user.is_admin) return;
    writing.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      await updateUserStatus(user.id, !user.is_disabled);
      title.current?.focus();
      setRevision((value) => value + 1);
      setFeedback('saved');
    } catch (error) {
      const status = error instanceof IdentityError ? error.status : undefined;
      if (status === 401) expireSession();
      else setFeedback(status === 409 ? 'protected' : status === 503 ? 'unavailable' : 'updateFailed');
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  function reload() {
    if (writing.current) return;
    title.current?.focus();
    setFeedback(undefined);
    setRevision((value) => value + 1);
  }

  function navigate(next: Partial<ReturnType<typeof usersQuery>>) {
    if (writing.current) return;
    setFeedback(undefined);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="portal-title" ref={title} tabIndex={-1}>{t.title}</h1>
        <DirectoryExport key={JSON.stringify([q, status])} locale={locale} q={q} status={status} expireSession={expireSession} />
      </div>
      <UserImportPreview locale={locale} expireSession={expireSession}
        onApplied={() => setRevision((value) => value + 1)} />
      <UserImportHistory key={revision} locale={locale} expireSession={expireSession} />
      <AccessCatalog locale={locale} expireSession={expireSession} />
      <PortalActivity locale={locale} expireSession={expireSession} />
      <section className="portal-panel mt-6">
        <form key={key} className="flex flex-wrap items-end gap-4" role="search" aria-label={t.title} onSubmit={apply}>
          <label className="portal-field min-w-0 flex-1 basis-56">
            <span>{t.search}</span>
            <input className="portal-input" name="q" type="search" disabled={pending} defaultValue={q ?? ''} maxLength={maxSearchLength} />
          </label>
          <label className="portal-field">
            <span>{t.status}</span>
            <select className="portal-input bg-[var(--panel)]" name="status" disabled={pending} defaultValue={status ?? ''}>
              <option value="">{t.all}</option>
              <option value="active">{t.active}</option>
              <option value="disabled">{t.disabled}</option>
            </select>
          </label>
          <button className="portal-button" type="submit" disabled={pending}>{t.apply}</button>
        </form>
        <p role="status">{pending ? t.saving : feedback === 'saved' ? t.saved : ''}</p>
        {feedback && feedback !== 'saved' && (
          <div className="mt-3">
            <p className="portal-error" role="alert">{t[feedback]}</p>
            <button className="portal-secondary mt-2 max-w-full whitespace-normal" type="button" onClick={reload}>{t.reload}</button>
          </div>
        )}
        <DirectoryResults key={JSON.stringify([q, status, page])} locale={locale} q={q} status={status} page={page}
          expireSession={expireSession} setPage={(page) => navigate({ page })} changeStatus={changeStatus}
          pending={pending} feedback={feedback} revision={revision} />
      </section>
    </>
  );
}

function DirectoryExport({ locale, q, status, expireSession }: Pick<ReturnType<typeof usersQuery>, 'q' | 'status'> & {
  locale: AuthLocale; expireSession: () => void;
}) {
  const t = copy[locale];
  const request = useRef<AbortController | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLayoutEffect(() => () => request.current?.abort(), []);

  async function exportCsv() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(undefined);
    try {
      await downloadUsersExport({ q, status }, controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof IdentityError ? cause.status : undefined;
      if (status === 401) expireSession();
      else setError(status === 422 ? t.exportLimit : t.exportFailed);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div>
      <button type="button" className="portal-secondary" disabled={pending} onClick={() => void exportCsv()}>
        {pending ? t.exporting : t.export}
      </button>
      {error && <p className="portal-error mt-2" role="alert">{error}</p>}
    </div>
  );
}

function DirectoryResults({ locale, q, status, page, expireSession, setPage, changeStatus, pending, feedback, revision }: ReturnType<typeof usersQuery> & {
  locale: AuthLocale; expireSession: () => void; setPage: (page: number) => void;
  changeStatus: (user: User) => Promise<void>; pending: boolean; feedback?: Feedback; revision: number;
}) {
  const t = copy[locale];
  const [result, setResult] = useState<UsersPage | 'failed' | 'forbidden'>();
  const [selected, setSelected] = useState<User>();
  const [historyUser, setHistoryUser] = useState<User>();
  const [roleUser, setRoleUser] = useState<User>();
  const roleTrigger = useRef<HTMLButtonElement>(null);
  const historyId = useId();
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const blocked = pending || feedback === 'protected' || feedback === 'unavailable';

  useLayoutEffect(() => {
    if (selected) cancel.current?.focus();
  }, [selected]);

  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);

  // Cancel at commit so a superseded request cannot expire the current view.
  useLayoutEffect(() => {
    setResult(undefined);
    setSelected(undefined);
    setHistoryUser(undefined);
    setRoleUser(undefined);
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
  }, [q, status, page, attempt, revision]);

  if (typeof result === 'string') return (
    <>
      <p className="portal-error" role="alert">{result === 'forbidden' ? authCopy[locale].forbidden : t.failed}</p>
      {result === 'failed' && <button className="portal-secondary mt-3" type="button" onClick={() => {
        setAttempt((value) => value + 1);
      }}>{t.retry}</button>}
    </>
  );

  const canAssignRoles = (result?.meta as (UsersPage['meta'] & { custom_role_assignment_available?: boolean }) | undefined)
    ?.custom_role_assignment_available === true;
  const current = result?.meta.current_page ?? page;
  const last = Math.min(result?.meta.last_page ?? 1, maxPage);
  const number = new Intl.NumberFormat(locale);
  return (
    <>
      <p role="status">{!result ? t.loading : result.data.length === 0 ? t.empty : t.page(number.format(current), number.format(last))}</p>
      {selected && (
        <InlineConfirmation prompt={selected.is_disabled ? t.confirmActivate(selected.name) : t.confirmDeactivate(selected.name)}>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="portal-secondary" type="button" ref={cancel} disabled={pending} onClick={() => {
              setSelected(undefined);
              trigger.current?.focus();
            }}>{t.cancel}</button>
            <button className="portal-button" type="button" disabled={blocked}
              onClick={() => void changeStatus(selected)}>{feedback === 'updateFailed' ? t.retry : t.confirm}</button>
          </div>
        </InlineConfirmation>
      )}
      {!!result?.data.length && (
        <div className="relative mt-3 max-w-full overflow-x-auto focus-visible:-outline-offset-2" role="region" aria-label={t.title} tabIndex={0}>
          <table className="w-full min-w-[36rem] table-fixed text-left [overflow-wrap:anywhere]" aria-label={t.title}>
            <thead><tr>
              <th scope="col" className="w-1/4 pb-2 pr-2">{t.name}</th>
              <th scope="col" className="w-[30%] pb-2 pr-2">{t.email}</th>
              <th scope="col" className="pb-2 pr-2">{t.role}</th>
              <th scope="col" className="w-1/5 pb-2">{t.status}</th>
            </tr></thead>
            <tbody>
              {result.data.map((user) => (
                <tr key={user.id} className="border-t border-[var(--line)] align-top">
                  <th scope="row" className="py-3 pr-2 font-semibold">{user.name}</th>
                  <td className="py-3 pr-2">{user.email}</td>
                  <td className="py-3 pr-2">{user.is_admin ? t.admin : t.member}</td>
                  <td className="py-3">
                    {user.requires_setup === true
                      ? <UserInvitationActions user={user} locale={locale} available={result.meta.invitation_available === true}
                        emailAvailable={result.meta.invitation_email_available === true}
                        disabled={blocked} expireSession={expireSession} />
                      : <div>{user.is_disabled ? t.disabled : t.active}</div>}
                    {!user.is_admin && user.requires_setup !== true && (
                      <button className="portal-secondary mt-2 max-w-full whitespace-normal" type="button" disabled={blocked}
                        aria-expanded={selected?.id === user.id}
                        aria-label={`${user.is_disabled ? t.activate : t.deactivate} · ${user.name}`}
                        onClick={(event) => {
                          trigger.current = event.currentTarget;
                          setSelected(user);
                        }}>{user.is_disabled ? t.activate : t.deactivate}</button>
                    )}
                    {canAssignRoles && !user.is_admin && !user.is_disabled && user.requires_setup !== true && (
                      <button className="portal-secondary mt-2 max-w-full whitespace-normal" type="button" disabled={blocked}
                        aria-haspopup="dialog" aria-label={`${roleAssignmentLabel[locale]} · ${user.name}`}
                        onClick={(event) => { roleTrigger.current = event.currentTarget; setRoleUser(user); }}>
                        {roleAssignmentLabel[locale]}
                      </button>
                    )}
                    <button className="portal-secondary mt-2 max-w-full whitespace-normal" type="button"
                      aria-expanded={historyUser?.id === user.id}
                      aria-controls={historyUser?.id === user.id ? historyId : undefined}
                      aria-label={`${statusHistoryLabel[locale]} · ${user.name}`}
                      onClick={(event) => {
                        historyTrigger.current = event.currentTarget;
                        setHistoryUser(historyUser?.id === user.id ? undefined : user);
                      }}>{statusHistoryLabel[locale]}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && (last > 1 || current > 1) && (
        <nav className="mt-3 flex flex-wrap gap-2" aria-label={t.pages}>
          <button className="portal-secondary" type="button" disabled={pending || current <= 1}
            onClick={() => setPage(Math.min(current - 1, last))}>{t.previous}</button>
          <button className="portal-secondary" type="button" disabled={pending || current >= last}
            onClick={() => setPage(current + 1)}>{t.next}</button>
        </nav>
      )}
      {roleUser && <RoleAssignmentDialog key={roleUser.id} user={roleUser} locale={locale} expireSession={expireSession}
        close={() => { setRoleUser(undefined); roleTrigger.current?.focus(); }} />}
      {historyUser && (
        <StatusHistory key={historyUser.id} id={historyId} user={historyUser} locale={locale}
          expireSession={expireSession} close={() => {
            setHistoryUser(undefined);
            historyTrigger.current?.focus();
          }} />
      )}
    </>
  );
}

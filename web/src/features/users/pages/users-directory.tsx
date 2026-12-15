import { AccessRequestMonitor } from '@/features/access-requests/components/access-request-monitor';
import { ApiHttpError } from '@/lib/api/errors';
import { useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import type { Locale } from '@/locales';
import { usersDirectoryCopy as copy } from '@/locales/users';
import { UserImportHistory } from '../components/user-import-history';
import { UserImportPreview } from '../components/user-import-preview';
import { AccessCatalog } from '../components/access-catalog';
import { PortalActivity } from '../components/portal-activity';
import { DirectoryExport } from '../components/directory-export';
import { DirectoryResults, type DirectoryFeedback } from '../components/directory-results';
import { maxSearchLength, updateUserStatus, usersQuery, type UsersPage } from '../api/users-api';

type User = UsersPage['data'][number];

export const usersTitle = { en: copy.en.title, id: copy.id.title };

export function UsersDirectory({ locale, expireSession }: { locale: Locale; expireSession: () => void }) {
  const t = copy[locale];
  const [search, setSearch] = useSearchParams();
  const { key } = useLocation();
  const { q, status, page } = usersQuery(search);
  const title = useRef<HTMLHeadingElement>(null);
  const writing = useRef(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState<DirectoryFeedback>();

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
      const status = error instanceof ApiHttpError ? error.status : undefined;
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
      <div id="users-imports" tabIndex={-1}><UserImportHistory key={revision} locale={locale} expireSession={expireSession} /></div>
      <AccessRequestMonitor locale={locale} expireSession={expireSession} />
      <div id="users-roles" tabIndex={-1}><AccessCatalog locale={locale} expireSession={expireSession} /></div>
      <div id="users-activity" tabIndex={-1}><PortalActivity locale={locale} expireSession={expireSession} /></div>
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

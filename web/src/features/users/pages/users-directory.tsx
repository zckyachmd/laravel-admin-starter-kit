import { SearchIcon, XIcon } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { DirectoryExport } from '../components/directory-export';
import { DirectoryFilters } from '../components/directory-filters';
import { DirectoryResults } from '../components/directory-results';
import type { DirectoryPresence } from '../components/user-summary';
import { listUsers, maxSearchLength, usersQuery, type UsersPage, type UsersQuery } from '../api/users-api';
import './users-directory.css';

type Result = UsersPage | 'failed' | 'forbidden' | 'missing';
type Snapshot = { key: string; result: Result };

export function UsersDirectory({ accountId, locale, expireSession, getPresence }: { accountId: number; locale: Locale; expireSession: () => void; getPresence?: DirectoryPresence }) {
  const t = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const [search, setSearch] = useSearchParams();
  const { q, status, page, sort, team_id } = usersQuery(search);
  const title = useRef<HTMLHeadingElement>(null);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const expire = useEffectEvent(expireSession);
  const key = JSON.stringify([q, status, page, sort, team_id, revision]);
  const result = snapshot?.key === key ? snapshot.result : undefined;
  const meta = typeof result === 'object' ? result.meta : undefined;
  const priorMeta = typeof snapshot?.result === 'object' ? snapshot.result.meta : undefined;
  const stats = meta?.stats ?? priorMeta?.stats;
  const number = new Intl.NumberFormat(locale);
  const team = team_id === undefined ? undefined : priorMeta?.teams?.find(({ id }) => id === team_id);

  useLayoutEffect(() => {
    const controller = new AbortController();
    listUsers({ q, status, page, sort, team_id }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setSnapshot({ key, result: data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const code = error instanceof ApiHttpError ? error.status : undefined;
      if (code === 401) expire();
      else setSnapshot({ key, result: code === 403 ? 'forbidden' : code === 404 ? 'missing' : 'failed' });
    });
    return () => controller.abort();
  }, [q, status, page, sort, team_id, key]);

  function navigate(next: UsersQuery) {
    const params = new URLSearchParams(search);
    for (const name of Object.keys(next) as Array<keyof UsersQuery>) {
      const value = next[name];
      if (value === undefined || (name === 'page' && value === 1) || (name === 'sort' && value === 'name_asc')) params.delete(name);
      else params.set(name, String(value));
    }
    if (params.toString() !== search.toString()) setSearch(params);
  }
  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    if (typeof value === 'string') navigate({ q: usersQuery(new URLSearchParams({ q: value })).q, page: 1 });
  }
  function reload() {
    title.current?.focus();
    setRevision((value) => value + 1);
  }

  return <div className="users-directory">
    <h1 className="ui-title" ref={title} tabIndex={-1}>{t.title}</h1>
    <div className="users-metrics-block">
      <p>{ui.audiences}</p>
      <dl className="users-metrics">
        {[[ui.total, stats?.total], [t.active, stats?.active], [t.disabled, stats?.disabled]].map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{typeof value === 'number' ? number.format(value) : result === undefined ? <Skeleton aria-hidden="true" /> : '—'}</dd></div>)}
      </dl>
    </div>
    <section className="users-panel">
      <div className="users-toolbar">
        <form key={q ?? ''} role="search" aria-label={t.title} onSubmit={applySearch}>
          <label className="users-search">
            <span className="sr-only">{t.search}</span><SearchIcon size={17} aria-hidden="true" />
            <input className="ui-input" name="q" type="search" placeholder={t.search} defaultValue={q ?? ''} maxLength={maxSearchLength} />
          </label>
        </form>
        <DirectoryFilters locale={locale} query={{ q, status, page, sort, team_id }} teams={priorMeta?.teams} apply={navigate} />
        <DirectoryExport key={JSON.stringify([q, status, sort, team_id])} locale={locale} query={{ q, status, sort, team_id }}
          total={meta?.total} expireSession={expireSession} />
      </div>
      <div className="users-toolbar-summary">
        <span aria-live="polite">{meta ? ui.results(number.format(meta.total)) : ''}</span>
        <div>
          {status && <Button variant="ghost" onClick={() => navigate({ status: undefined, page: 1 })}>
            {status === 'active' ? t.active : t.disabled}<XIcon size={12} aria-hidden="true" />
          </Button>}
          {team && <Button variant="ghost" onClick={() => navigate({ team_id: undefined, page: 1 })}>{team.name}<XIcon size={12} aria-hidden="true" /></Button>}
        </div>
      </div>
      <DirectoryResults key={key} accountId={accountId} locale={locale} query={{ q, status, page, sort, team_id }} result={result} expireSession={expireSession}
        setQuery={navigate} reload={reload} getPresence={getPresence} restoreDirectoryFocus={() => title.current?.focus()} />
    </section>
  </div>;
}

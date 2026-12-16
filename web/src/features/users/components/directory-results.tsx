import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { roleAssignmentCopy, usersDirectoryCopy as copy } from '@/locales/users';
import { InlineConfirmation } from '@/components/inline-confirmation';
import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { StatusHistory, statusHistoryLabel } from './status-history';
import { roleAssignmentLabel, RoleAssignmentDialog } from './role-assignment';
import { listUsers, maxPage, usersQuery, type UsersPage } from '../api/users-api';

type User = UsersPage['data'][number];
export type DirectoryFeedback = 'saved' | 'protected' | 'unavailable' | 'updateFailed';

export function DirectoryResults({ locale, q, status, page, expireSession, setPage, changeStatus, pending, feedback, revision }: ReturnType<typeof usersQuery> & {
  locale: Locale; expireSession: () => void; setPage: (page: number) => void;
  changeStatus: (user: User) => Promise<void>; pending: boolean; feedback?: DirectoryFeedback; revision: number;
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
      const code = error instanceof ApiHttpError ? error.status : undefined;
      if (code === 401) expire();
      else setResult(code === 403 ? 'forbidden' : 'failed');
    });
    return () => controller.abort();
  }, [q, status, page, attempt, revision]);

  if (typeof result === 'string') return (
    <>
      <p className="ui-error" role="alert">{result === 'forbidden' ? authCopy[locale].forbidden : t.failed}</p>
      {result === 'failed' && <button className="ui-button-secondary mt-3" type="button" onClick={() => {
        setAttempt((value) => value + 1);
      }}>{t.retry}</button>}
    </>
  );

  const canAssignRoles = result?.meta.custom_role_assignment_available === true;
  const canEditCustom = (user: User) => canAssignRoles && !user.is_admin && !user.platform_role && !user.is_disabled && user.requires_setup !== true;
  const current = result?.meta.current_page ?? page;
  const last = Math.min(result?.meta.last_page ?? 1, maxPage);
  const number = new Intl.NumberFormat(locale);
  return (
    <>
      <p role="status">{!result ? t.loading : result.data.length === 0 ? t.empty : t.page(number.format(current), number.format(last))}</p>
      {selected && (
        <InlineConfirmation prompt={selected.is_disabled ? t.confirmActivate(selected.name) : t.confirmDeactivate(selected.name)}>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="ui-button-secondary" type="button" ref={cancel} disabled={pending} onClick={() => {
              setSelected(undefined);
              trigger.current?.focus();
            }}>{t.cancel}</button>
            <button className="ui-button" type="button" disabled={blocked}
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
                  <td className="py-3 pr-2">{user.platform_role === 'super-admin' ? roleAssignmentCopy[locale].superAdmin : user.platform_role === 'app-admin' ? roleAssignmentCopy[locale].appAdmin : user.is_admin ? t.admin : roleAssignmentCopy[locale].noPlatformRole}</td>
                  <td className="py-3">
                    <div>{user.requires_setup ? t.setupRequired : user.is_disabled ? t.disabled : t.active}</div>
                    {!user.is_admin && !user.platform_role && user.requires_setup !== true && (
                      <button className="ui-button-secondary mt-2 max-w-full whitespace-normal" type="button" disabled={blocked}
                        aria-expanded={selected?.id === user.id}
                        aria-label={`${user.is_disabled ? t.activate : t.deactivate} · ${user.name}`}
                        onClick={(event) => {
                          trigger.current = event.currentTarget;
                          setSelected(user);
                        }}>{user.is_disabled ? t.activate : t.deactivate}</button>
                    )}
                    {(Boolean(user.platform_role) || canEditCustom(user)) && (
                      <button className="ui-button-secondary mt-2 max-w-full whitespace-normal" type="button" disabled={blocked}
                        aria-haspopup="dialog" aria-label={`${roleAssignmentLabel[locale]} · ${user.name}`}
                        onClick={(event) => { roleTrigger.current = event.currentTarget; setRoleUser(user); }}>
                        {roleAssignmentLabel[locale]}
                      </button>
                    )}
                    <button className="ui-button-secondary mt-2 max-w-full whitespace-normal" type="button"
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
          <button className="ui-button-secondary" type="button" disabled={pending || current <= 1}
            onClick={() => setPage(Math.min(current - 1, last))}>{t.previous}</button>
          <button className="ui-button-secondary" type="button" disabled={pending || current >= last}
            onClick={() => setPage(current + 1)}>{t.next}</button>
        </nav>
      )}
      {roleUser && <RoleAssignmentDialog key={roleUser.id} user={roleUser} locale={locale} expireSession={expireSession}
        platformRole={roleUser.platform_role}
        canEdit={canEditCustom(roleUser)}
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

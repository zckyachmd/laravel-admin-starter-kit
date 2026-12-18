import { Alert, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { roleAssignmentCopy as text } from '@/locales/users';
export { roleAssignmentLabel } from '@/locales/users';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { InlineConfirmation } from '@/components/inline-confirmation';
import type { Locale } from '@/locales';
import { readRoleAssignments, RoleAssignmentError, writeRoleAssignment, type AssignableRole, type RoleAssignments } from '../api/role-assignment-api';

type Problem = 'refreshFailed' | 'forbidden' | 'unavailable' | 'stale' | 'conflict' | 'invalidPassword' | 'invalidTotp' | 'failed';
function problem(error: unknown): Problem {
  if (error instanceof RoleAssignmentError && error.field === 'totp_code') return 'invalidTotp';
  if (error instanceof RoleAssignmentError && error.field === 'password') return 'invalidPassword';
  const status = error instanceof ApiHttpError ? error.status : undefined;
  if (status === 403) return 'forbidden';
  if (status === 404) return 'unavailable';
  if (status === 419) return 'stale';
  if (status === 409) return 'conflict';
  return 'failed';
}

export function roleAssignmentAction(role: AssignableRole, hasAssignment: boolean) {
  if (role.assigned) return 'remove';
  if (role.assignable && !hasAssignment) return 'assign';
}

type PlatformRole = 'super-admin' | 'app-admin' | null;

export function RoleAssignmentDialog({ user, accountId, locale, close, expireSession, teamId, teamName, platformRole, canEdit = true, onChanged, contentClassName }: {
  contentClassName?: string;
  user: { id: string; name: string }; accountId: string; teamId?: string; teamName?: string; platformRole?: PlatformRole;
  canEdit?: boolean; onChanged?: () => void; locale: Locale; close: () => void; expireSession: () => void;
}) {
  const t = text[locale];
  const opener = useRef<HTMLElement>(null);
  const write = useRef<AbortController>(null);
  const title = useId();
  const [data, setData] = useState<RoleAssignments>();
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [pending, setPending] = useState<AssignableRole>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<Problem>();
  const [needsCode, setNeedsCode] = useState(false);
  const expire = useEffectEvent(expireSession);
  const scope = teamId === undefined ? t.application : teamName ? `${t.team}: ${teamName}` : t.team;

  useEffect(() => () => write.current?.abort(), []);

  useEffect(() => {
    if (!canEdit) return;
    const controller = new AbortController();
    readRoleAssignments(user.id, controller.signal, teamId, page).then((result) => {
      if (!controller.signal.aborted) { setData(result.assignments); setLastPage(result.lastPage); }
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiHttpError && reason.status === 401) expire();
      else setError(problem(reason));
    });
    return () => controller.abort();
  }, [user.id, attempt, teamId, page, canEdit]);

  function reload() {
    setData(undefined);
    setPending(undefined);
    setError(undefined);
    setNeedsCode(false);
    setAttempt((old) => old + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !pending || write.current) return;
    const values = new FormData(event.currentTarget);
    const passwordInput = event.currentTarget.elements.namedItem('password');
    const codeInput = event.currentTarget.elements.namedItem('totp_code');
    const controller = new AbortController();
    write.current = controller;
    setSaving(true);
    setError(undefined);
    setSaved(false);
    let committed = false;
    try {
      await writeRoleAssignment(user.id, pending.id, !pending.assigned, {
        password: String(values.get('password') ?? ''),
        ...(data?.requires_totp || needsCode ? { totp_code: String(values.get('totp_code') ?? '') } : {}),
      }, accountId, controller.signal, teamId);
      committed = true;
      if (controller.signal.aborted) return;
      setData(undefined);
      setPending(undefined);
      setNeedsCode(false);
      setSaved(true);
      onChanged?.();

      const confirmed = await readRoleAssignments(user.id, controller.signal, teamId, page);
      if (!controller.signal.aborted) {
        setData(confirmed.assignments);
        setLastPage(confirmed.lastPage);
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiHttpError && reason.status === 401) { expireSession(); return; }
      const issue = committed ? 'refreshFailed' : problem(reason);
      if (issue === 'invalidTotp') setNeedsCode(true);
      if (['forbidden', 'unavailable', 'conflict', 'failed'].includes(issue)) { setData(undefined); setPending(undefined); }
      setError(issue);
    } finally {
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
      if (codeInput instanceof HTMLInputElement) codeInput.value = '';
      if (!controller.signal.aborted) { write.current = null; setSaving(false); }
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) close(); }}>
    <DialogContent placement="responsive" className={`p-4 sm:p-5 ${contentClassName ?? ''}`} onPointerDownOutside={(event) => event.preventDefault()}
      onEscapeKeyDown={(event) => { if (saving) event.preventDefault(); }}
      onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      }}>
    <DialogTitle className="ui-dialog-title">{t.title}: {user.name}</DialogTitle>
    <DialogDescription className="text-sm"><span className="font-medium">{t.scope}:</span> {scope}</DialogDescription>
    {teamId === undefined && platformRole !== undefined && (
      <div className="my-3 grid gap-1 rounded-md border border-[var(--line)] p-3 text-sm">
        <strong>{platformRole === 'super-admin' ? t.superAdmin : platformRole === 'app-admin' ? t.appAdmin : t.noPlatformRole}</strong>
        <p>{t.protectedRole}</p>
      </div>
    )}
    {canEdit && <p className="text-sm">{teamId === undefined ? t.note : locale === 'id' ? 'Peran ini hanya mengubah akses anggota di tim yang dipilih.' : 'These roles only change access within the selected team.'}</p>}
    {canEdit && !data && !error && <p role="status">{t.loading}</p>}
    {saved && !error && <Alert role="status" variant="success" autoDismiss><AlertDescription>{t.saved}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" id={title + '-error'} dismissible={error !== 'invalidPassword' && error !== 'invalidTotp'}><AlertDescription>{saved ? t.refreshFailed : t[error]}</AlertDescription></Alert>}
    {(error && (saved || error === 'conflict' || error === 'failed')) && <Button variant="secondary" className="mt-2" onClick={reload}>{t.retry}</Button>}
    {data && data.roles.length === 0 && <p>{t.empty}</p>}
    {data && <ul className="mt-3 divide-y divide-[var(--line)]">{data.roles.map((role) => {
      const action = roleAssignmentAction(role, teamId === undefined && data.roles.some((item) => item.assigned));
      return <li key={role.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0"><span className="break-all font-medium">{role.name}</span>
          {role.assigned && <p className="text-xs">{t.assigned}</p>}
          {!role.assigned && !action && <p className="text-xs">{t.unavailableRole}</p>}
          {role.permissions.length > 0 && <p className="break-all text-sm">{role.permissions.join(', ')}</p>}
        </div>
        {action && <Button variant="secondary" disabled={!!pending} aria-label={`${t[action]}: ${role.name}`}
          onClick={() => { setSaved(false); setError(undefined); setPending(role); }}>{t[action]}</Button>}
      </li>;
    })}</ul>}
    {data && !pending && lastPage > 1 && <div className="flex gap-2">
      <Button variant="secondary" disabled={page <= 1} onClick={() => { setData(undefined); setPage(page - 1); }}>{locale === 'id' ? 'Sebelumnya' : 'Previous'}</Button>
      <Button variant="secondary" disabled={page >= lastPage} onClick={() => { setData(undefined); setPage(page + 1); }}>{locale === 'id' ? 'Selanjutnya' : 'Next'}</Button>
    </div>}
    {pending && <InlineConfirmation prompt={pending.assigned ? t.removePrompt(pending.name) : t.assignPrompt(pending.name)}>
      <form className="mt-3 grid gap-3" onSubmit={(event) => void submit(event)}>
        <div className="grid gap-1">
          <label htmlFor="role-assignment-password">{t.password}</label>
          <PasswordInput id="role-assignment-password" aria-invalid={error === 'invalidPassword' || undefined}
            aria-describedby={error === 'invalidPassword' ? title + '-error' : undefined} locale={locale} name="password" autoComplete="current-password" required disabled={saving} />
        </div>
        {(data?.requires_totp || needsCode) && <label className="grid gap-1"><span>{t.totp}</span>
          <input className="ui-input" name="totp_code" aria-invalid={error === 'invalidTotp' || undefined}
            aria-describedby={error === 'invalidTotp' ? title + '-error' : undefined} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving} /></label>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={saving} onClick={() => { setPending(undefined); setError(undefined); }}>{t.cancel}</Button>
          <Button type="submit" disabled={saving}>{saving ? t.saving : pending.assigned ? t.remove : t.assign}</Button>
        </div>
      </form>
    </InlineConfirmation>}
    {!pending && <div className="mt-4 flex justify-end"><Button variant="secondary" disabled={saving} onClick={close}>{t.close}</Button></div>}
    </DialogContent>
  </Dialog>;
}

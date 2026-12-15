import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/ui/inline-confirmation';
import { IdentityError } from '@/features/auth';
import type { Locale } from '@/locales';
import { readRoleAssignments, RoleAssignmentError, writeRoleAssignment, type AssignableRole, type RoleAssignments } from '../api/role-assignment-api';

const text = {
  en: {
    title: 'Custom role', note: 'A custom role does not give this member access to the admin portal. A member can have one custom role.',
    loading: 'Loading roles…', empty: 'No custom roles are available.', assigned: 'Assigned', unavailableRole: 'Cannot be assigned',
    assign: 'Assign', remove: 'Remove', close: 'Close', cancel: 'Cancel', retry: 'Reload roles', saved: 'Assignment updated.',
    assignPrompt: (role: string) => `Assign ${role} to this member?`, removePrompt: (role: string) => `Remove ${role} from this member?`,
    password: 'Confirm your current password', totp: 'Authenticator code', saving: 'Saving…',
    forbidden: 'You do not have permission to manage this member’s custom role.',
    unavailable: 'Custom roles are not available for this member.',
    stale: 'Your form security check expired. Enter your password and try again.',
    conflict: 'The member’s roles changed. Reload the list before trying again.',
    invalidPassword: 'Enter your current password again.',
    invalidTotp: 'Enter a fresh six-digit authenticator code and your password.',
    failed: 'Could not confirm the member’s roles. Reload the list before trying again.',
  },
  id: {
    title: 'Peran khusus', note: 'Peran khusus tidak memberi anggota akses ke portal admin. Setiap anggota hanya bisa memiliki satu peran khusus.',
    loading: 'Memuat peran…', empty: 'Tidak ada peran khusus yang tersedia.', assigned: 'Ditetapkan', unavailableRole: 'Tidak dapat ditetapkan',
    assign: 'Tetapkan', remove: 'Lepas', close: 'Tutup', cancel: 'Batal', retry: 'Muat ulang peran', saved: 'Penetapan diperbarui.',
    assignPrompt: (role: string) => `Tetapkan ${role} ke anggota ini?`, removePrompt: (role: string) => `Lepas ${role} dari anggota ini?`,
    password: 'Konfirmasi kata sandi saat ini', totp: 'Kode autentikator', saving: 'Menyimpan…',
    forbidden: 'Anda tidak memiliki izin mengelola peran khusus anggota ini.',
    unavailable: 'Peran khusus tidak tersedia untuk anggota ini.',
    stale: 'Pemeriksaan keamanan formulir kedaluwarsa. Masukkan kata sandi dan coba lagi.',
    conflict: 'Peran anggota telah berubah. Muat ulang daftar sebelum mencoba lagi.',
    invalidPassword: 'Masukkan kembali kata sandi saat ini.',
    invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.',
    failed: 'Peran anggota belum dapat dipastikan. Muat ulang daftar sebelum mencoba lagi.',
  },
} satisfies Record<Locale, Record<string, string | ((role: string) => string)>>;

export const roleAssignmentLabel = { en: text.en.title, id: text.id.title };

type Problem = 'forbidden' | 'unavailable' | 'stale' | 'conflict' | 'invalidPassword' | 'invalidTotp' | 'failed';
function problem(error: unknown): Problem {
  if (error instanceof RoleAssignmentError && error.field === 'totp_code') return 'invalidTotp';
  if (error instanceof RoleAssignmentError && error.field === 'password') return 'invalidPassword';
  const status = error instanceof IdentityError ? error.status : undefined;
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

export function RoleAssignmentDialog({ user, locale, close, expireSession }: {
  user: { id: number; name: string }; locale: Locale; close: () => void; expireSession: () => void;
}) {
  const t = text[locale];
  const dialog = useRef<HTMLDialogElement>(null);
  const write = useRef<AbortController>(null);
  const title = useId();
  const [data, setData] = useState<RoleAssignments>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<AssignableRole>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<Problem>();
  const [needsCode, setNeedsCode] = useState(false);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { write.current?.abort(); if (element?.open) element.close(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readRoleAssignments(user.id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      if (reason instanceof IdentityError && reason.status === 401) expire();
      else setError(problem(reason));
    });
    return () => controller.abort();
  }, [user.id, attempt]);

  function reload() {
    setData(undefined);
    setPending(undefined);
    setError(undefined);
    setSaved(false);
    setNeedsCode(false);
    setAttempt((old) => old + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || write.current) return;
    const values = new FormData(event.currentTarget);
    const passwordInput = event.currentTarget.elements.namedItem('password');
    const codeInput = event.currentTarget.elements.namedItem('totp_code');
    const controller = new AbortController();
    write.current = controller;
    setSaving(true);
    setError(undefined);
    setSaved(false);
    try {
      await writeRoleAssignment(user.id, pending.id, !pending.assigned, {
        password: String(values.get('password') ?? ''),
        ...(data?.requires_totp || needsCode ? { totp_code: String(values.get('totp_code') ?? '') } : {}),
      }, controller.signal);
      const confirmed = await readRoleAssignments(user.id, controller.signal);
      if (!controller.signal.aborted) {
        setData(confirmed);
        setPending(undefined);
        setNeedsCode(false);
        setSaved(true);
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof IdentityError && reason.status === 401) { expireSession(); return; }
      const issue = problem(reason);
      if (issue === 'invalidTotp') setNeedsCode(true);
      if (['forbidden', 'unavailable', 'conflict', 'failed'].includes(issue)) { setData(undefined); setPending(undefined); }
      setError(issue);
    } finally {
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
      if (codeInput instanceof HTMLInputElement) codeInput.value = '';
      if (!controller.signal.aborted) { write.current = null; setSaving(false); }
    }
  }

  return <dialog ref={dialog} aria-labelledby={title} onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}
    className="portal-panel m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto text-[var(--text)] backdrop:bg-black/50">
    <h2 id={title}>{t.title}: {user.name}</h2>
    <p className="text-sm">{t.note}</p>
    {!data && !error && <p role="status">{t.loading}</p>}
    {saved && <p role="status">{t.saved}</p>}
    {error && <p className="portal-error" role="alert">{t[error]}</p>}
    {(error === 'conflict' || error === 'failed') && <Button variant="secondary" className="mt-2" onClick={reload}>{t.retry}</Button>}
    {data && data.roles.length === 0 && <p>{t.empty}</p>}
    {data && <ul className="mt-3 divide-y divide-[var(--line)]">{data.roles.map((role) => {
      const action = roleAssignmentAction(role, data.roles.some((item) => item.assigned));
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
    {pending && <InlineConfirmation prompt={pending.assigned ? t.removePrompt(pending.name) : t.assignPrompt(pending.name)}>
      <form className="mt-3 grid gap-3" onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1"><span>{t.password}</span>
          <input className="portal-input" name="password" type="password" autoComplete="current-password" required disabled={saving} /></label>
        {(data?.requires_totp || needsCode) && <label className="grid gap-1"><span>{t.totp}</span>
          <input className="portal-input" name="totp_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving} /></label>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={saving} onClick={() => { setPending(undefined); setError(undefined); }}>{t.cancel}</Button>
          <Button type="submit" disabled={saving}>{saving ? t.saving : pending.assigned ? t.remove : t.assign}</Button>
        </div>
      </form>
    </InlineConfirmation>}
    {!pending && <div className="mt-4 flex justify-end"><Button variant="secondary" onClick={close}>{t.close}</Button></div>}
  </dialog>;
}

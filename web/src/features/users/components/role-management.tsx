import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { IdentityError } from '@/features/auth';
import type { Locale } from '@/locales';
import { readRoles, RoleWriteError, saveRole, type PortalRole, type RoleCatalog } from '../api/roles-api';

const text = {
  en: {
    title: 'Role definitions', description: 'Define permission sets here. This does not assign roles to users.',
    add: 'Add custom role', edit: 'Edit', editRole: 'Edit custom role', system: 'System role · read only',
    custom: 'Custom role', noPermissions: 'No permissions', empty: 'No role definitions.', loading: 'Loading role definitions…',
    failed: 'Role definitions could not be loaded.', retry: 'Try again', success: 'Role saved.', cancel: 'Cancel',
    name: 'Role name', nameHint: 'Use lowercase letters, digits, hyphens or periods, e.g. content-reviewer.', permissions: 'Permissions', password: 'Confirm your current password',
    totp: 'Authenticator code', save: 'Save role', saving: 'Saving…', denied: 'You no longer have permission to save roles.',
    invalid: 'Review the role name and selected permissions.', invalidPassword: 'Enter your current password again.',
    invalidTotp: 'Enter a fresh six-digit authenticator code and your password.', unavailable: 'Could not save the role. Try again.',
    staleForm: 'Your session is still active. Re-enter your confirmation and save again.',
    immutable: 'A system role or a role in use cannot be changed.',
  },
  id: {
    title: 'Definisi peran', description: 'Atur kumpulan izin di sini. Pengaturan ini tidak menetapkan peran ke pengguna.',
    add: 'Tambah peran khusus', edit: 'Edit', editRole: 'Edit peran khusus', system: 'Peran sistem · hanya baca',
    custom: 'Peran khusus', noPermissions: 'Tidak ada izin', empty: 'Belum ada definisi peran.', loading: 'Memuat definisi peran…',
    failed: 'Definisi peran tidak dapat dimuat.', retry: 'Coba lagi', success: 'Peran tersimpan.', cancel: 'Batal',
    name: 'Nama peran', nameHint: 'Gunakan huruf kecil, angka, tanda hubung, atau titik. Contoh: peninjau-konten.', permissions: 'Izin', password: 'Konfirmasi kata sandi saat ini',
    totp: 'Kode autentikator', save: 'Simpan peran', saving: 'Menyimpan…', denied: 'Anda tidak lagi memiliki izin untuk menyimpan peran.',
    invalid: 'Periksa nama peran dan izin yang dipilih.', invalidPassword: 'Masukkan kembali kata sandi saat ini.',
    invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.', unavailable: 'Peran tidak dapat disimpan. Coba lagi.',
    staleForm: 'Sesi masih aktif. Ulangi konfirmasi lalu simpan lagi.',
    immutable: 'Peran sistem atau peran yang sedang dipakai tidak dapat diubah.',
  },
};

export function RoleManagement({ locale, expireSession }: { locale: Locale; expireSession: () => void }) {
  const t = text[locale];
  const [catalog, setCatalog] = useState<RoleCatalog | null | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<PortalRole | 'new'>();
  const [saved, setSaved] = useState(false);
  const heading = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const request = new AbortController();
    readRoles(request.signal).then((result) => {
      if (!request.signal.aborted) setCatalog(result);
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof IdentityError && error.status === 401) expire();
      else setCatalog('failed');
    });
    return () => request.abort();
  }, [attempt]);

  if (catalog === null) return null;
  if (!catalog) return <p role="status" className="mt-4 text-sm text-[var(--muted)]">{t.loading}</p>;
  if (catalog === 'failed') return <div className="mt-4">
    <p role="alert" className="portal-error">{t.failed}</p>
    <Button variant="secondary" onClick={() => { setCatalog(undefined); setAttempt((current) => current + 1); }}>{t.retry}</Button>
  </div>;

  return <section className="mt-5 border-t border-[var(--line)] pt-4" aria-labelledby={heading}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 id={heading} className="font-semibold">{t.title}</h3><p className="text-sm text-[var(--muted)]">{t.description}</p></div>
      <Button variant="secondary" onClick={(event) => { trigger.current = event.currentTarget; setSaved(false); setEditor('new'); }}>{t.add}</Button>
    </div>
    {saved && <p role="status" className="mt-3">{t.success}</p>}
    {!catalog.roles.length && <p className="mt-3 text-sm text-[var(--muted)]">{t.empty}</p>}
    <RoleList locale={locale} roles={catalog.roles} edit={(role, element) => { trigger.current = element; setSaved(false); setEditor(role); }} />
    {editor && <RoleEditor locale={locale} role={editor === 'new' ? undefined : editor} catalog={catalog} expireSession={expireSession}
      close={() => { setEditor(undefined); trigger.current?.focus(); }}
      onSaved={(role) => {
        setCatalog({ ...catalog, roles: editor === 'new' ? [...catalog.roles, role] : catalog.roles.map((item) => item.id === role.id ? role : item) });
        setSaved(true);
        setEditor(undefined);
        trigger.current?.focus();
      }} />}
  </section>;
}

export function RoleList({ locale, roles, edit }: { locale: Locale; roles: PortalRole[]; edit: (role: PortalRole, trigger: HTMLButtonElement) => void }) {
  const t = text[locale];
  return (
    <ul className="mt-3 divide-y divide-[var(--line)]">
      {roles.map((role) => <li key={role.id} className="flex flex-wrap justify-between gap-2 py-3">
        <div className="min-w-0">
          <span className="break-words font-medium">{role.name}</span>
          <p className="text-xs text-[var(--muted)]">{role.is_system ? t.system : t.custom}</p>
          <p className="mt-1 break-words text-sm text-[var(--muted)]">{role.permissions.join(', ') || t.noPermissions}</p>
        </div>
        {!role.is_system && <Button variant="secondary" aria-label={`${t.edit}: ${role.name}`} onClick={(event) => edit(role, event.currentTarget)}>{t.edit}</Button>}
      </li>)}
    </ul>
  );
}

export function RoleEditor({ locale, role, catalog, close, onSaved, expireSession }: {
  locale: Locale; role?: PortalRole; catalog: RoleCatalog; close: () => void; onSaved: (role: PortalRole) => void; expireSession: () => void;
}) {
  const t = text[locale];
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<AbortController>(null);
  const heading = useId();
  const [selected, setSelected] = useState(() => new Set(role?.permissions));
  const [totp, setTotp] = useState(catalog.requires_totp === true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { current.current?.abort(); if (element?.open) element.close(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (current.current) return;
    const fields = new FormData(event.currentTarget);
    const passwordInput = event.currentTarget.elements.namedItem('password');
    const codeInput = event.currentTarget.elements.namedItem('totp_code');
    const request = new AbortController();
    current.current = request;
    setSaving(true);
    setError('');
    try {
      const result = await saveRole(role?.id, {
        name: String(fields.get('name') ?? '').trim(), permissions: [...selected], password: String(fields.get('password') ?? ''),
        ...(totp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}),
      }, request.signal);
      if (!request.signal.aborted) onSaved(result);
    } catch (reason) {
      if (request.signal.aborted) return;
      if (reason instanceof IdentityError && reason.status === 401) { expireSession(); return; }
      if (reason instanceof RoleWriteError && reason.field === 'totp_code') { setTotp(true); setError(t.invalidTotp); }
      else if (reason instanceof RoleWriteError && reason.field === 'password') setError(t.invalidPassword);
      else if (reason instanceof IdentityError && reason.status === 422) setError(t.invalid);
      else if (reason instanceof IdentityError && reason.status === 419) setError(t.staleForm);
      else if (reason instanceof IdentityError && reason.status === 409) setError(t.immutable);
      else if (reason instanceof IdentityError && [403, 404].includes(reason.status)) setError(t.denied);
      else setError(t.unavailable);
    } finally {
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
      if (codeInput instanceof HTMLInputElement) codeInput.value = '';
      if (!request.signal.aborted) { current.current = null; setSaving(false); }
    }
  }

  return <dialog ref={dialog} aria-labelledby={heading} onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}
    className="portal-panel m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto text-[var(--text)] backdrop:bg-black/50">
    <h3 id={heading} className="text-lg font-semibold">{role ? t.editRole : t.add}</h3>
    <p className="mt-1 text-sm text-[var(--muted)]">{t.description}</p>
    <form className="mt-4 grid gap-4" onSubmit={submit}>
      <label className="grid gap-1"><span>{t.name}</span><input className="portal-input" name="name" defaultValue={role?.name} required pattern="[a-z][a-z0-9]*(?:[.\-][a-z0-9]+)*" maxLength={64} disabled={saving} />
        <span className="text-xs text-[var(--muted)]">{t.nameHint}</span></label>
      <fieldset className="grid gap-2" disabled={saving}><legend>{t.permissions}</legend>
        {catalog.permissions.length === 0 && <p>{t.noPermissions}</p>}
        {catalog.permissions.map((permission) => <label key={permission} className="flex min-w-0 items-start gap-2">
          <input type="checkbox" className="mt-1 shrink-0" checked={selected.has(permission)} onChange={(event) => {
            const checked = event.currentTarget.checked;
            setSelected((old) => { const next = new Set(old); if (checked) next.add(permission); else next.delete(permission); return next; });
          }} /><span className="break-all">{permission}</span>
        </label>)}
      </fieldset>
      <label className="grid gap-1"><span>{t.password}</span><input className="portal-input" name="password" type="password" autoComplete="current-password" required disabled={saving} /></label>
      {totp && <label className="grid gap-1"><span>{t.totp}</span><input className="portal-input" name="totp_code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving} /></label>}
      {error && <p className="portal-error" role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" onClick={close} disabled={saving}>{t.cancel}</Button>
        <Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button>
      </div>
    </form>
  </dialog>;
}

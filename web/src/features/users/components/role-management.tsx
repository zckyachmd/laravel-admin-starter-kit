import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { roleManagementCopy as text } from '@/locales/users';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { ChevronDownIcon } from 'lucide-react';
import type { Locale } from '@/locales';
import './roles-page.css';
import { groupRolePermissions } from './role-permissions';
import { readRoles, RoleWriteError, saveRole, type RoleDefinition, type RoleCatalog } from '../api/roles-api';

export function RoleManagement({ locale, expireSession, teamId, accountId }: { locale: Locale; accountId: string; expireSession: () => void; teamId?: string }) {
  const t = text[locale];
  const [catalog, setCatalog] = useState<RoleCatalog | null | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [editor, setEditor] = useState<RoleDefinition | 'new'>();
  const [saved, setSaved] = useState(false);
  const heading = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const request = new AbortController();
    readRoles(request.signal, teamId, page).then((result) => {
      if (!request.signal.aborted) {
        setCatalog(result?.catalog ?? null);
        setLastPage(result?.lastPage ?? 1);
      }
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      else setCatalog('failed');
    });
    return () => request.abort();
  }, [attempt, teamId, page]);

  function navigate(next: number) {
    setCatalog(undefined);
    setPage(next);
  }

  if (catalog === null) return null;
  if (!catalog) return <p role="status" className="mt-4 text-sm text-[var(--muted)]">{t.loading}</p>;
  if (catalog === 'failed') return <Alert variant="destructive" className="mt-4">
    <AlertDescription>{t.failed}</AlertDescription>
    <AlertAction><Button variant="secondary" onClick={() => { setCatalog(undefined); setAttempt((current) => current + 1); }}>{t.retry}</Button></AlertAction>
  </Alert>;

  return <section className="roles-card ui-panel" aria-labelledby={heading}>
    <div className="roles-section-header">
      <div><h2 id={heading} className="roles-heading">{t.title}</h2><p className="text-sm text-[var(--muted)]">{t.description}</p></div>
      <Button variant="secondary" onClick={(event) => { trigger.current = event.currentTarget; setSaved(false); setEditor('new'); }}>{t.add}</Button>
    </div>
    {saved && <Alert role="status" variant="success" autoDismiss className="mt-3"><AlertDescription>{t.success}</AlertDescription></Alert>}
    {!catalog.roles.length && <p className="mt-3 text-sm text-[var(--muted)]">{t.empty}</p>}
    <RoleList locale={locale} roles={catalog.roles} edit={(role, element) => { trigger.current = element; setSaved(false); setEditor(role); }} />
    {lastPage > 1 && <div className="mt-3 flex gap-2">
      <Button variant="secondary" disabled={page <= 1} onClick={() => navigate(page - 1)}>{locale === 'id' ? 'Sebelumnya' : 'Previous'}</Button>
      <Button variant="secondary" disabled={page >= lastPage} onClick={() => navigate(page + 1)}>{locale === 'id' ? 'Selanjutnya' : 'Next'}</Button>
    </div>}
    {editor && <RoleEditor accountId={accountId} teamId={teamId} locale={locale} role={editor === 'new' ? undefined : editor} catalog={catalog} expireSession={expireSession}
      close={(reload) => {
        setEditor(undefined);
        if (reload) setAttempt((current) => current + 1);
        trigger.current?.focus();
      }}
      onSaved={(role) => {
        if (teamId !== undefined) setAttempt((current) => current + 1);
        else setCatalog({ ...catalog, roles: editor === 'new' ? [...catalog.roles, role] : catalog.roles.map((item) => item.id === role.id ? role : item) });
        setSaved(true);
        setEditor(undefined);
        trigger.current?.focus();
      }} />}
  </section>;
}

export function RoleList({ locale, roles, edit }: { locale: Locale; roles: RoleDefinition[]; edit: (role: RoleDefinition, trigger: HTMLButtonElement) => void }) {
  const t = text[locale];
  return (
    <ul className="roles-rows">
      {roles.map((role) => <li key={role.id} className="roles-row">
        <div className="min-w-0">
          <span className="break-words font-medium">{role.name}</span>
          <p className="text-xs text-[var(--muted)]">{role.is_system ? t.system : t.custom}</p>
          {role.permissions.length > 0
            ? <PermissionSummary locale={locale} permissions={role.permissions} />
            : <p className="text-sm">{t.noPermissions}</p>}
        </div>
        {!role.is_system && <Button variant="secondary" aria-label={`${t.edit}: ${role.name}`} onClick={(event) => edit(role, event.currentTarget)}>{t.edit}</Button>}
      </li>)}
    </ul>
  );
}

function PermissionSummary({ locale, permissions }: { locale: Locale; permissions: string[] }) {
  const t = text[locale];
  const groups = groupRolePermissions(locale, permissions);
  return <>
    <ul className="roles-permission-overview" aria-label={t.permissions}>
      {groups.map(({ group, label, options }) => <li key={group}>{label} · {options.length}</li>)}
    </ul>
    <details className="roles-permission-summary">
      <summary><span>{t.permissionDetails}</span><span>{t.permissionCount(permissions.length)}</span></summary>
      <div className="roles-permission-details">
        {groups.map(({ group, label, options }) => <div key={group}>
          <p>{label}</p>
          <ul>{options.map(({ id, label: name }) => <li key={id}>
            <span>{name}</span>{name !== id && <code>{id}</code>}
          </li>)}</ul>
        </div>)}
      </div>
    </details>
  </>;
}

// Keep the browser rule in sync with WriteRoleDefinitionRequest.
const roleNamePattern = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
function validateRoleName(input: HTMLTextAreaElement, hint: string) {
  const { value } = input;
  input.setCustomValidity(value && (value.length > 64 || roleNamePattern.exec(value)?.[0] !== value) ? hint : '');
}

export function RoleEditor({ locale, role, catalog, close, onSaved, expireSession, teamId, accountId }: {
  locale: Locale; accountId: string; role?: RoleDefinition; teamId?: string; catalog: RoleCatalog; close: (reload?: boolean) => void; onSaved: (role: RoleDefinition) => void; expireSession: () => void;
}) {
  const t = text[locale];
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<AbortController>(null);
  const heading = useId();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState(() => new Set(role?.permissions));
  const [totp, setTotp] = useState(catalog.requires_totp === true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { current.current?.abort(); if (element?.open) element.close(); };
  }, []);

  function dismiss(reload?: boolean) {
    // The opener is inert until the native modal leaves the top layer.
    dialog.current?.close();
    close(reload);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (current.current || stale) return;
    const nameInput = event.currentTarget.elements.namedItem('name');
    if (nameInput instanceof HTMLTextAreaElement) {
      validateRoleName(nameInput, t.nameHint);
      if (!nameInput.reportValidity()) return;
    }
    const fields = new FormData(event.currentTarget);
    const passwordInput = event.currentTarget.elements.namedItem('password');
    const codeInput = event.currentTarget.elements.namedItem('totp_code');
    const request = new AbortController();
    current.current = request;
    setSaving(true);
    setError('');
    try {
      const result = await saveRole(role, {
        name: String(fields.get('name') ?? '').trim(), permissions: [...selected], password: String(fields.get('password') ?? ''),
        ...(totp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}),
      }, accountId, request.signal, teamId);
      if (!request.signal.aborted) {
        dialog.current?.close();
        onSaved(result);
      }
    } catch (reason) {
      if (request.signal.aborted) return;
      if (reason instanceof ApiHttpError && reason.status === 401) { expireSession(); return; }
      if (reason instanceof RoleWriteError && reason.field === 'totp_code') { setTotp(true); setError(t.invalidTotp); }
      else if (reason instanceof RoleWriteError && reason.field === 'password') setError(t.invalidPassword);
      else if (reason instanceof ApiHttpError && reason.status === 422) setError(t.invalid);
      else if (reason instanceof ApiHttpError && reason.status === 419) setError(t.staleForm);
      else if (reason instanceof ApiHttpError && reason.status === 412) { setStale(true); setError(t.staleRole); }
      else if (reason instanceof ApiHttpError && reason.status === 409) setError(t.immutable);
      else if (reason instanceof ApiHttpError && [403, 404].includes(reason.status)) setError(t.denied);
      else setError(t.unavailable);
    } finally {
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
      if (codeInput instanceof HTMLInputElement) codeInput.value = '';
      if (!request.signal.aborted) { current.current = null; setSaving(false); }
    }
  }

  return <dialog ref={dialog} aria-labelledby={heading} onCancel={(event) => { event.preventDefault(); if (!saving) dismiss(stale); }}
    className="roles-editor ui-panel">
    <h2 id={heading} className="roles-heading">{role ? t.editRole : t.add}</h2>
    <p className="mt-1 text-sm text-[var(--muted)]">{t.description}</p>
    <form className="mt-4 grid gap-4" onSubmit={submit}>
      <Field className="roles-name-field">
        <FieldLabel htmlFor={heading + '-name'}>{t.name}</FieldLabel>
        <textarea id={heading + '-name'} className="ui-input roles-name-input" name="name" rows={1} defaultValue={role?.name}
          required maxLength={64} spellCheck={false} autoCapitalize="none" autoComplete="off" disabled={saving}
          aria-describedby={heading + '-name-hint'}
          onChange={(event) => validateRoleName(event.currentTarget, t.nameHint)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault(); }} />
        <span id={heading + '-name-hint'} className="text-xs text-[var(--muted)]">{t.nameHint}</span>
      </Field>
      <fieldset className="roles-permissions" disabled={saving}><legend>{t.permissions}</legend>
        {catalog.permissions.length === 0 && <p>{t.noPermissions}</p>}
        {groupRolePermissions(locale, catalog.permissions).map(({ group, label, options }, index) => {
          const open = expanded[group] ?? index === 0;
          const selection = t.permissionSelection(options.filter(({ id }) => selected.has(id)).length, options.length);
          const panelId = heading + '-' + group;
          return <fieldset key={group} className="roles-permission-group" data-expanded={open}>
            <legend>
              <span className="roles-permission-group-label">{label}</span>
              <button className="roles-permission-group-toggle" type="button" aria-expanded={open} aria-controls={panelId}
                onClick={() => setExpanded((previous) => ({ ...previous, [group]: !(previous[group] ?? index === 0) }))}>
                <span>{label}</span><span className="roles-permission-group-meta">{selection}<ChevronDownIcon size={16} aria-hidden="true" /></span>
              </button>
            </legend>
            <div id={panelId} className="roles-permission-grid">
              {options.map(({ id, label: name }) => <label key={id} className="roles-permission-option">
                <input type="checkbox" value={id} className="shrink-0" checked={selected.has(id)} onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelected((old) => { const next = new Set(old); if (checked) next.add(id); else next.delete(id); return next; });
                }} /><span className="wrap-anywhere">{name}</span>
              </label>)}
            </div>
          </fieldset>;
        })}
      </fieldset>
      <div className="grid gap-1">
        <label htmlFor="role-definition-password">{t.password}</label>
        <PasswordInput id="role-definition-password" locale={locale} name="password" autoComplete="current-password" required disabled={saving} />
      </div>
      {totp && <label className="grid gap-1"><span>{t.totp}</span><input className="ui-input" name="totp_code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving} /></label>}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" onClick={() => dismiss(stale)} disabled={saving}>{t.cancel}</Button>
        {stale ? <Button type="button" onClick={() => dismiss(true)}>{t.reloadRoles}</Button>
          : <Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button>}
      </div>
    </form>
  </dialog>;
}

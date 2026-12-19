import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { roleManagementCopy as text } from '@/locales/users';
import { PortalLink } from '@/lib/portal-routing';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { SelectField } from '@/components/ui/select-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Field, FieldLabel } from '@/components/ui/field';
import { ArrowLeftIcon, ChevronDownIcon, ChevronRightIcon, LockKeyholeIcon, PlusIcon, SearchIcon, ShieldIcon, XIcon } from 'lucide-react';
import type { Locale } from '@/locales';
import './roles-page.css';
import { groupRolePermissions } from './role-permissions';
import { readRoles, RoleWriteError, saveRole, type RoleDefinition, type RoleCatalog } from '../api/roles-api';

type RoleKind = 'all' | 'protected' | 'custom';

export function RoleManagement({ locale, expireSession, teamId, teamName, accountId, scopeControls, emptyScope, membersHref }: {
  locale: Locale; accountId: string; expireSession: () => void; teamId?: string; teamName?: string;
  scopeControls?: ReactNode; emptyScope?: string; membersHref?: string;
}) {
  const t = text[locale];
  const [catalog, setCatalog] = useState<RoleCatalog | null | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<RoleKind>('all');
  const [selected, setSelected] = useState<number>();
  const [editor, setEditor] = useState<RoleDefinition | 'new'>();
  const [saved, setSaved] = useState(false);
  const heading = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    if (emptyScope) return;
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
  }, [attempt, teamId, page, emptyScope]);

  function navigate(next: number) {
    setCatalog(undefined);
    setPage(next);
  }

  const scope = teamId ? t.teamScope : t.appScope;
  const scopeName = teamId && teamName ? `${t.teamRole} · ${teamName}` : teamId ? t.teamRole : t.applicationRole;
  const needle = query.trim().toLocaleLowerCase(locale);
  const ready = !emptyScope && catalog && catalog !== 'failed' ? catalog : undefined;
  const visible = ready?.roles.filter((role) => (kind === 'all' || role.is_system === (kind === 'protected'))
    && `${role.name} ${roleTitle(role, locale, teamId !== undefined)}`.toLocaleLowerCase(locale).includes(needle)) ?? [];
  const current = visible.find((role) => role.id === selected) ?? visible[0];
  const scopePicker = scopeControls || <div className="roles-index-scope"><span>{scope}</span>{teamId && teamName && <small>{teamName}</small>}</div>;

  return <section className="roles-index" aria-labelledby={heading}>
    <div className="roles-index-header">
      <div>
        <h1 className="roles-index-title">{t.indexTitle}</h1>
        <h2 id={heading} className="sr-only">{t.title}</h2>
        <p className="roles-index-intro">{t.indexDescription}</p>
      </div>
      {ready && <Button className="roles-index-create" onClick={(event) => { trigger.current = event.currentTarget; setSaved(false); setEditor('new'); }}>
        <PlusIcon size={16} aria-hidden="true"/>{t.createRole}
      </Button>}
    </div>
    {scopePicker}
    {emptyScope ? <p className="roles-index-notice">{emptyScope}</p>
      : catalog === null ? <p className="roles-index-notice">{t.catalogUnavailable}</p>
      : catalog === 'failed' ? <Alert variant="destructive">
        <AlertDescription>{t.failed}</AlertDescription>
        <AlertAction><Button variant="secondary" onClick={() => { setCatalog(undefined); setAttempt((current) => current + 1); }}>{t.retry}</Button></AlertAction>
      </Alert>
      : ready ? <>
        {saved && <Alert role="status" variant="success" autoDismiss><AlertDescription>{t.success}</AlertDescription></Alert>}
        <RoleCatalogue locale={locale} roles={visible} role={current} scope={scopeName} query={query} setQuery={setQuery}
          kind={kind} setKind={setKind} membersHref={membersHref} teamScoped={teamId !== undefined}
          select={setSelected} edit={(role, element) => { trigger.current = element; setSaved(false); setEditor(role); }}
          empty={needle || kind !== 'all' ? t.noMatches : t.empty} page={page} lastPage={lastPage} navigate={navigate} />
      </> : <div role="status" className="roles-catalogue roles-catalogue-loading"><span className="sr-only">{t.loading}</span>
        <Skeleton className="min-h-36 rounded-2xl" /><Skeleton className="min-h-36 rounded-2xl" />
      </div>}
    {editor && ready && <RoleEditor accountId={accountId} teamId={teamId} locale={locale} role={editor === 'new' ? undefined : editor} catalog={ready} expireSession={expireSession}
      close={(reload) => {
        setEditor(undefined);
        if (reload) setAttempt((current) => current + 1);
        trigger.current?.focus();
      }}
      onSaved={(role) => {
        setSelected(role.id);
        if (kind === 'protected') setKind('all');
        if (query && !role.name.toLocaleLowerCase(locale).includes(needle)) setQuery('');
        if (teamId !== undefined) setAttempt((current) => current + 1);
        else setCatalog({ ...ready, roles: editor === 'new' ? [...ready.roles, role] : ready.roles.map((item) => item.id === role.id ? role : item) });
        setSaved(true);
        setEditor(undefined);
        trigger.current?.focus();
      }} />}
  </section>;
}

function roleTitle(role: RoleDefinition, locale: Locale, teamScoped = false): string {
  if (role.is_system && role.name === 'super-admin') return 'Super Admin';
  if (role.is_system && role.name === 'app-admin') return locale === 'id' ? 'Admin aplikasi' : 'App Admin';
  if (role.is_system && role.name === 'admin') return teamScoped ? (locale === 'id' ? 'Admin tim' : 'Team Admin') : 'Admin';
  return role.name;
}

export function RoleCatalogue({ locale, roles, role, scope, query, setQuery, kind = 'all', setKind, membersHref, teamScoped, select, edit, empty, page, lastPage, navigate }: {
  locale: Locale; roles: RoleDefinition[]; role?: RoleDefinition; scope: string; query: string; setQuery: (query: string) => void;
  kind?: RoleKind; setKind?: (kind: RoleKind) => void; membersHref?: string; teamScoped?: boolean;
  select: (id: number) => void; edit: (role: RoleDefinition, trigger: HTMLButtonElement) => void; empty: string;
  page: number; lastPage: number; navigate: (page: number) => void;
}) {
  const t = text[locale];
  const id = useId();
  const [showDetail, setShowDetail] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = role && showDetail;
  const groups = [
    [t.builtIns, roles.filter((item) => item.is_system)],
    [t.customRoles, roles.filter((item) => !item.is_system)],
  ] as const;
  function inspect(next: RoleDefinition) {
    select(next.id);
    setShowDetail(true);
    requestAnimationFrame(() => {
      if (back.current?.getClientRects().length) heading.current?.focus({ preventScroll: true });
    });
  }

  function returnToList() {
    setShowDetail(false);
    requestAnimationFrame(() => {
      const selectedButton = choices.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      (selectedButton ?? search.current)?.focus({ preventScroll: true });
    });
  }

  return <div className="roles-catalogue" data-view={panel ? 'detail' : 'list'}>
    <div className="roles-catalogue-list ui-panel" ref={choices}>
      <InputGroup className="roles-catalogue-search">
        <SearchIcon size={16} aria-hidden="true"/>
        <InputGroupInput ref={search} type="search" aria-label={lastPage > 1 ? t.searchPage : t.searchRoles}
          placeholder={lastPage > 1 ? t.searchPage : t.searchRoles} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
        {query && <InputGroupButton aria-label={t.clearSearch} onClick={() => { setQuery(''); search.current?.focus(); }}><XIcon size={16} aria-hidden="true"/></InputGroupButton>}
      </InputGroup>
      {setKind && <div className="roles-kind-filter">
        <h3>{t.indexTitle}</h3>
        <label className="sr-only" htmlFor={id+'-kind'}>{t.roleType}</label>
        <SelectField id={id+'-kind'} value={kind} onValueChange={(value) => setKind(value === 'protected' || value === 'custom' ? value : 'all')}
          nonModal options={[{ value: 'all', label: t.allTypes }, { value: 'protected', label: t.builtIns }, { value: 'custom', label: t.customRoles }]}/>
      </div>}
      {roles.length === 0 && <p className="roles-catalogue-empty">{empty}</p>}
      {groups.map(([label, items], i) => items.length > 0 && <div key={label} className="roles-choice-group">
        <h3 id={id+'-group-'+i}>{label}</h3>
        <ul aria-labelledby={id+'-group-'+i}>
          {items.map((item) => {
            const title = roleTitle(item, locale, teamScoped);
            const Icon = item.is_system ? LockKeyholeIcon : ShieldIcon;
            return <li key={item.id}><button type="button" className="roles-choice" aria-pressed={role?.id === item.id}
              aria-label={title} aria-describedby={id+'-role-'+item.id} onClick={() => inspect(item)}>
              <Icon size={16} aria-hidden="true"/>
              <span className="roles-choice-label"><strong>{title}</strong>
                <small id={id+'-role-'+item.id}>{item.is_system ? t.protectedRole : t.permissionCount(item.permissions.length)}</small>
              </span><ChevronRightIcon size={14} className="roles-choice-chevron" aria-hidden="true"/>
            </button></li>;
          })}
        </ul>
      </div>)}
      {lastPage > 1 && <div className="roles-pagination">
        <Button variant="secondary" disabled={page <= 1} onClick={() => navigate(page - 1)}>{t.previous}</Button>
        <Button variant="secondary" disabled={page >= lastPage} onClick={() => navigate(page + 1)}>{t.next}</Button>
      </div>}
    </div>
    {role && <div className="roles-catalogue-detail ui-panel" role="region" aria-labelledby={id+'-detail'}>
      <Button ref={back} variant="ghost" className="roles-detail-back" onClick={returnToList}><ArrowLeftIcon size={16} aria-hidden="true"/>{t.backToRoles}</Button>
      <header className="roles-detail-header">
        <div>
          <h3 id={id+'-detail'} ref={heading} tabIndex={-1}>{roleTitle(role, locale, teamScoped)}</h3>
          <p>{scope}</p>
        </div>
        <div className="roles-detail-actions">
          {membersHref && <PortalLink className="ui-button-secondary" to={membersHref}>{t.openMembers}</PortalLink>}
          {!role.is_system && <Button variant="secondary" aria-label={`${t.editPermissions}: ${role.name}`} onClick={(event) => edit(role, event.currentTarget)}>{t.editPermissions}</Button>}
        </div>
      </header>
      <div className="roles-detail-body">
        {role.is_system && <p className="roles-system-note"><LockKeyholeIcon size={16} aria-hidden="true"/>{t.system}</p>}
        <div className="roles-detail-permissions">
          <h4>{t.permissions}</h4><span>{t.permissionCount(role.permissions.length)}</span>
        </div>
        {role.permissions.length > 0 ? <PermissionSummary key={role.id} locale={locale} permissions={role.permissions} /> : <p className="roles-catalogue-empty">{t.noPermissions}</p>}
      </div>
    </div>}
  </div>;
}

function PermissionSummary({ locale, permissions }: { locale: Locale; permissions: string[] }) {
  const t = text[locale];
  const groups = groupRolePermissions(locale, permissions);
  return <>
    <dl className="roles-permission-overview" aria-label={t.permissions}>
      {groups.map(({ group, label, options }) => <div key={group} className="roles-permission-overview-row">
        <dt>{label}</dt>
        <dd>{options.map(({ id, label: name }) => <span key={id}>{name}</span>)}</dd>
      </div>)}
    </dl>
    <details className="roles-permission-summary">
      <summary>{t.permissionDetails}</summary>
      <div className="roles-permission-details">
        {groups.map(({ group, label, options }) => <div key={group}>
          <p>{label}</p>
          <ul>{options.map(({ id }) => <li key={id}>
            <code>{id}</code>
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

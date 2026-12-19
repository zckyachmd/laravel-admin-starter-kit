import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { PasswordInput } from '@/components/password-input';
import { roleManagementCopy as text } from '@/locales/users';
import { PageHeading } from '@/components/page-heading';
import { toast } from 'sonner';
import { useBlocker } from '@tanstack/react-router';
import { PortalLink, usePortalNavigate } from '@/lib/portal-routing';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { RolePermissionPicker } from './role-permission-picker';
import { InputGroup, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Field, FieldLabel } from '@/components/ui/field';
import { ArrowLeftIcon, CheckIcon, LockKeyholeIcon, PencilIcon, PlusIcon, SearchIcon, ShieldIcon, UsersIcon, XIcon } from 'lucide-react';
import type { Locale } from '@/locales';
import './roles-page.css';
import { groupRolePermissions } from './role-permissions';
import { readRoles, RoleWriteError, saveRole, type RoleDefinition, type RoleCatalog } from '../api/roles-api';

export function RoleManagement({ locale, expireSession, teamId, teamName, scopeControls, headerTools, emptyScope, editorHref, initialPage, initialRole }: {
  locale: Locale; expireSession: () => void; teamId?: string; teamName?: string;
  scopeControls?: ReactNode; headerTools?: ReactNode; emptyScope?: string; editorHref: (page: number, role?: number) => string; initialPage: number; initialRole?: number;
}) {
  const t = text[locale];
  const [catalog, setCatalog] = useState<RoleCatalog | null | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(initialPage);
  const [lastPage, setLastPage] = useState(1);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialRole);
  const heading = useId();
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
  const visible = ready?.roles.filter((role) => `${role.name} ${roleTitle(role, locale, teamId !== undefined)}`.toLocaleLowerCase(locale).includes(needle)) ?? [];
  const current = visible.find((role) => role.id === selected) ?? visible[0];
  const scopePicker = scopeControls || <div className="roles-index-scope"><span>{scope}</span>{teamId && teamName && <small>{teamName}</small>}</div>;

  return <section className="roles-index" aria-labelledby={heading}>
    <header className="roles-index-header">
      <div>
        <h1 className="roles-index-title">{t.indexTitle}</h1>
        <h2 id={heading} className="sr-only">{t.title}</h2>
        <p className="roles-index-intro">{t.indexDescription}</p>
      </div>
      {(headerTools || ready) && <div className="roles-header-tools">
        {headerTools}
        {ready && <PortalLink className="ui-button roles-index-create" to={editorHref(page)}>
          <PlusIcon size={16} aria-hidden="true"/>{t.createRole}
        </PortalLink>}
      </div>}
    </header>
    {scopePicker}
    {emptyScope ? <p className="roles-index-notice">{emptyScope}</p>
      : catalog === null ? <p className="roles-index-notice">{t.catalogUnavailable}</p>
      : catalog === 'failed' ? <Alert variant="destructive">
        <AlertDescription>{t.failed}</AlertDescription>
        <AlertAction><Button variant="secondary" onClick={() => { setCatalog(undefined); setAttempt((current) => current + 1); }}>{t.retry}</Button></AlertAction>
      </Alert>
      : ready ? <>
        <RoleCatalogue locale={locale} roles={visible} role={current} scope={scopeName} query={query} setQuery={setQuery}
          teamScoped={teamId !== undefined} select={setSelected} editHref={(role) => editorHref(page, role.id)}
          empty={needle ? t.noMatches : t.empty} page={page} lastPage={lastPage} navigate={navigate} />
      </> : <div role="status" className="roles-catalogue roles-catalogue-loading"><span className="sr-only">{t.loading}</span>
        <div className="roles-catalogue-list ui-panel grid gap-2" aria-hidden="true">
          <Skeleton className="h-4 w-20"/>
          <Skeleton className="h-11 rounded-xl"/>
          {[64, 48, 72].map((width) => <div key={width} className="flex h-11 items-center gap-3 px-2">
            <Skeleton className="size-4 shrink-0"/><Skeleton className="h-3.5" style={{ width: `${width}%` }}/>
          </div>)}
        </div>
        <div className="roles-catalogue-detail ui-panel" aria-hidden="true">
          <div className="roles-detail-header">
            <div className="roles-detail-identity grid gap-2"><Skeleton className="h-6 w-36 max-w-full"/><Skeleton className="h-3 w-48 max-w-full"/></div>
            <Skeleton className="h-11 w-28 rounded-xl"/>
          </div>
          <div className="roles-detail-body">
            <Skeleton className="h-4 w-24"/>
            {[56, 70].map((width) => <div key={width} className="roles-permission-overview-row">
              <Skeleton className="h-3.5 w-24 max-w-full"/><Skeleton className="h-3.5" style={{ width: `${width}%` }}/>
            </div>)}
          </div>
        </div>
      </div>}
  </section>;
}

function roleTitle(role: RoleDefinition, locale: Locale, teamScoped = false): string {
  if (role.is_system && role.name === 'super-admin') return 'Super Admin';
  if (role.is_system && role.name === 'app-admin') return locale === 'id' ? 'Admin aplikasi' : 'App Admin';
  if (role.is_system && role.name === 'admin') return teamScoped ? (locale === 'id' ? 'Admin tim' : 'Team Admin') : 'Admin';
  return role.name;
}

export function RoleCatalogue({ locale, roles, role, scope, query, setQuery, teamScoped, select, editHref, empty, page, lastPage, navigate }: {
  locale: Locale; roles: RoleDefinition[]; role?: RoleDefinition; scope: string; query: string; setQuery: (query: string) => void;
  teamScoped?: boolean; select: (id: number) => void; editHref: (role: RoleDefinition) => string; empty: string;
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
      <h3 className="roles-list-heading">{t.catalogueList}</h3>
      <InputGroup className="roles-catalogue-search">
        <SearchIcon size={16} aria-hidden="true"/>
        <InputGroupInput ref={search} type="search" aria-label={lastPage > 1 ? t.searchPage : t.searchRoles}
          placeholder={lastPage > 1 ? t.searchPage : t.searchRoles} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
        {query && <InputGroupButton aria-label={t.clearSearch} onClick={() => { setQuery(''); search.current?.focus(); }}><XIcon size={16} aria-hidden="true"/></InputGroupButton>}
      </InputGroup>
      {roles.length === 0 && <p className="roles-catalogue-empty">{empty}</p>}
      {roles.length > 0 && <ul className="roles-choices" aria-label={t.indexTitle}>
        {roles.map((item) => {
          const title = roleTitle(item, locale, teamScoped);
          const Icon = item.is_system ? LockKeyholeIcon : ShieldIcon;
          return <li key={item.id}><button type="button" className="roles-choice" aria-pressed={role?.id === item.id}
            aria-label={title} aria-describedby={id+'-role-'+item.id} onClick={() => inspect(item)}>
            <Icon size={16} aria-hidden="true"/>
            <span className="roles-choice-label"><strong>{title}</strong>
              <small id={id+'-role-'+item.id}>{item.assigned_users_count === undefined
                ? t.permissionCount(item.permissions.length) : t.assignedUsers(item.assigned_users_count)}</small>
            </span>
          </button></li>;
        })}
      </ul>}
      {lastPage > 1 && <div className="roles-pagination">
        <Button variant="secondary" disabled={page <= 1} onClick={() => navigate(page - 1)}>{t.previous}</Button>
        <Button variant="secondary" disabled={page >= lastPage} onClick={() => navigate(page + 1)}>{t.next}</Button>
      </div>}
    </div>
    {role && <div className="roles-catalogue-detail ui-panel" role="region" aria-labelledby={id+'-detail'}>
      <Button ref={back} variant="ghost" className="roles-detail-back" onClick={returnToList}><ArrowLeftIcon size={16} aria-hidden="true"/>{t.backToRoles}</Button>
      <header className="roles-detail-header">
        <div className="roles-detail-identity">
          <h3 id={id+'-detail'} ref={heading} tabIndex={-1}>{roleTitle(role, locale, teamScoped)}</h3>
          <div className="roles-detail-facts">
            <p className="roles-detail-meta">{scope}{' '}
              <span className="roles-detail-count"><span aria-hidden="true">·</span>{' '}{t.permissionCount(role.permissions.length)}</span>
            </p>
            {role.assigned_users_count !== undefined && <p className="roles-detail-usage">
              <UsersIcon size={14} aria-hidden="true"/>{t.assignedUsers(role.assigned_users_count)}
            </p>}
          </div>
        </div>
        {role.is_system ? <p className="roles-system-note"><LockKeyholeIcon size={14} aria-hidden="true"/>{t.system}</p>
          : <PortalLink className="ui-button-secondary roles-index-edit"
          aria-label={`${t.editRole}: ${role.name}`} to={editHref(role)}><PencilIcon size={15} aria-hidden="true"/>{t.editRole}</PortalLink>}
      </header>
      <div className="roles-detail-body">
        <h4 id={id+'-permissions'} className="roles-detail-permissions">{t.permissions}</h4>
        {role.permissions.length > 0 ? <div key={role.id} className="roles-detail-scroll" role="region" aria-labelledby={id+'-permissions'} tabIndex={0}>
          <PermissionSummary locale={locale} permissions={role.permissions} />
        </div> : <p className="roles-catalogue-empty">{t.noPermissions}</p>}
      </div>
    </div>}
  </div>;
}

function PermissionSummary({ locale, permissions }: { locale: Locale; permissions: string[] }) {
  const t = text[locale];
  const groups = groupRolePermissions(locale, permissions);
  return <dl className="roles-permission-overview" aria-label={t.permissions}>
    {groups.map(({ group, label, options }) => <div key={group} className="roles-permission-overview-row">
      <dt>{label}</dt>
      <dd><ul>{options.map(({ id, label: name }) => <li key={id}><CheckIcon size={14} aria-hidden="true"/><span>{name}</span></li>)}</ul></dd>
    </div>)}
  </dl>;
}

// Keep the browser rule in sync with WriteRoleDefinitionRequest.
const roleNamePattern = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
function validateRoleName(input: HTMLTextAreaElement, hint: string) {
  const { value } = input;
  input.setCustomValidity(value && (value.length > 64 || roleNamePattern.exec(value)?.[0] !== value) ? hint : '');
}

export function RoleEditorPage({ locale, expireSession, accountId, teamId, teamName, page, roleId, indexHref }: {
  locale: Locale; expireSession: () => void; accountId: string; teamId?: string; teamName?: string;
  page: number; roleId?: number; indexHref: (role?: number, created?: boolean) => string;
}) {
  const t = text[locale];
  const go = usePortalNavigate();
  const expire = useEffectEvent(expireSession);
  const title = roleId === undefined ? t.createRole : t.editRole;
  const [catalog, setCatalog] = useState<RoleCatalog | null | 'failed'>();
  const [attempt, retry] = useState(0);
  const heading = useRef<HTMLDivElement>(null);

  const [dirty, setDirty] = useState(false);
  const bypassDiscard = useRef(false);
  const discardTrigger = useRef<HTMLElement | null>(null);
  const scope = teamName ? `${t.teamRole} · ${teamName}` : t.applicationRole;
  const returnToIndex = () => void go(indexHref(roleId), { replace: true });
  const blocker = useBlocker({
    withResolver: true,
    enableBeforeUnload: () => dirty && !bypassDiscard.current,
    shouldBlockFn: ({ current, next }) => {
      if (!dirty || bypassDiscard.current || current.pathname === next.pathname) return false;
      discardTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return true;
    },
  });

  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  useEffect(() => {
    const request = new AbortController();
    readRoles(request.signal, teamId, page).then((result) => {
      if (!request.signal.aborted) setCatalog(result?.catalog ?? null);
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expire();
      else setCatalog('failed');
    });
    return () => request.abort();
  }, [attempt, page, teamId]);

  const role = catalog && catalog !== 'failed' ? catalog.roles.find((item) => item.id === roleId) : undefined;
  const editorContext = role?.assigned_users_count === undefined ? scope : `${scope} · ${t.assignedUsers(role.assigned_users_count)}`;
  return <section className="roles-page roles-editor-page" aria-label={title}>
    <div ref={heading} tabIndex={-1} className="outline-none">
      <PageHeading title={title} description={editorContext} actions={
        <PortalLink className="ui-button-secondary roles-editor-back" to={indexHref(roleId)}>
          <ArrowLeftIcon size={16} aria-hidden="true"/>{t.backToRoles}
        </PortalLink>
      }/>
    </div>
    {catalog === undefined ? <div role="status" className="roles-editor">
      <span className="sr-only">{t.loading}</span>
      <div className="roles-editor-form" aria-hidden="true">
        <div className="roles-editor-fields">
          <div className="ui-panel grid gap-2">
            <Skeleton className="h-4 w-20"/><Skeleton className="h-11 rounded-xl"/><Skeleton className="h-3 w-48 max-w-full"/>
          </div>
          <div className="ui-panel">
            <Skeleton className="h-5 w-28"/>
            <div className="roles-permission-toolbar mt-2"><Skeleton className="h-11 rounded-xl"/><Skeleton className="h-11 rounded-xl"/></div>
            {[72, 112, 88].map((width) => <div className="flex h-11 items-center gap-2 border-t border-[var(--line)] px-2" key={width}>
              <Skeleton className="size-4 shrink-0"/><Skeleton className="h-3.5" style={{ width }}/>
            </div>)}
          </div>
        </div>
        <div className="roles-editor-actions">
          <Skeleton className="h-4 w-28"/>
          <div className="roles-editor-buttons"><Skeleton className="h-11 w-16 rounded-xl"/><Skeleton className="h-11 w-28 rounded-xl"/></div>
        </div>
      </div>
    </div>
      : catalog === 'failed' ? <Alert variant="destructive">
        <AlertDescription>{t.failed}</AlertDescription>
        <AlertAction><Button variant="secondary" onClick={() => { setCatalog(undefined); retry((n) => n + 1); }}>{t.retry}</Button></AlertAction>
      </Alert>
      : !catalog || (roleId !== undefined && (!role || role.is_system)) ? <Alert variant="warning"><AlertDescription>{t.catalogUnavailable}</AlertDescription></Alert>
      : <RoleEditor {...{ locale, role, catalog, teamId, accountId }}
        expireSession={() => { bypassDiscard.current = true; expireSession(); }}
        scope={scope} onDirtyChange={setDirty} close={returnToIndex}
        onReload={() => { bypassDiscard.current = true; returnToIndex(); }}
        onSaved={(result) => {
          bypassDiscard.current = true;
          toast.success(t.success);
          void go(indexHref(result.id, roleId === undefined), { replace: true });
        }}/>}
    <Dialog open={blocker.status === 'blocked'} onOpenChange={(open) => { if (!open) blocker.reset?.(); }}>
      <DialogContent size="compact" placement="responsive" onCloseAutoFocus={(event) => {
        event.preventDefault();
        discardTrigger.current?.focus();
      }}>
        <DialogHeader title={t.discardRoleTitle} closeLabel={t.closeRoleDialog}/>
        <div className="roles-review-content">
          <DialogDescription>{t.discardRoleDescription}</DialogDescription>
          <div className="roles-review-actions" data-slot="dialog-footer">
            <Button variant="secondary" onClick={() => blocker.reset?.()}>{t.keepEditingRole}</Button>
            <Button onClick={() => blocker.proceed?.()}>{t.discardRole}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}

export function RoleEditor({ locale, role, catalog, close, onSaved, expireSession, teamId, accountId, scope, onDirtyChange, onReload }: {
  locale: Locale; accountId: string; role?: RoleDefinition; teamId?: string; catalog: RoleCatalog; scope?: string;
  close: () => void; onSaved: (role: RoleDefinition) => void; expireSession: () => void;
  onDirtyChange?: (dirty: boolean) => void; onReload?: () => void;
}) {
  const t = text[locale];
  const current = useRef<AbortController>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const dialogAnchor = useRef<HTMLParagraphElement>(null);
  const heading = useId();
  const [original] = useState(() => new Set(role?.permissions));
  const [name, setName] = useState(role?.name ?? '');
  const [selected, setSelected] = useState(() => new Set(role?.permissions));
  const [step, setStep] = useState<'review' | 'verify'>();
  const [totp, setTotp] = useState(catalog.requires_totp === true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);

  const added = [...selected].filter((id) => !original.has(id));
  const removed = [...original].filter((id) => !selected.has(id));
  const dirty = name !== (role?.name ?? '') || added.length > 0 || removed.length > 0;
  const valid = name.length <= 64 && roleNamePattern.exec(name)?.[0] === name;
  const reviewTitle = role ? t.reviewChanges : t.reviewRole;

  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { if (step) dialogAnchor.current?.focus({ preventScroll: true }); }, [step]);

  function updatePermission(id: string, enabled: boolean) {
    setSelected((old) => {
      const next = new Set(old);
      if (enabled) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function openReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || stale || (role && !dirty)) return;
    setError('');
    setStep('review');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (current.current || stale || step !== 'verify') return;
    const fields = new FormData(event.currentTarget);
    const passwordInput = event.currentTarget.elements.namedItem('password');
    const codeInput = event.currentTarget.elements.namedItem('totp_code');
    const request = new AbortController();
    current.current = request;
    setSaving(true);
    setError('');
    try {
      // The existing write endpoint verifies proof and saves atomically.
      const result = await saveRole(role, {
        name, permissions: [...selected], password: String(fields.get('password') ?? ''),
        ...(totp ? { totp_code: String(fields.get('totp_code') ?? '') } : {}),
      }, accountId, request.signal, teamId);
      if (!request.signal.aborted) onSaved(result);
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

  return <div className="roles-editor">
    <form className="roles-editor-form" onSubmit={openReview}>
      <div className="roles-editor-fields">
        <div className="roles-editor-identity ui-panel">
          <Field className="roles-name-field">
            <FieldLabel htmlFor={heading + '-name'}>{t.name}</FieldLabel>
            <textarea id={heading + '-name'} className="ui-input roles-name-input" name="name" rows={1} value={name}
              required maxLength={64} spellCheck={false} autoCapitalize="none" autoComplete="off" disabled={saving}
              aria-describedby={heading + '-name-hint'}
              onChange={(event) => {
                validateRoleName(event.currentTarget, t.nameHint);
                setName(event.currentTarget.value);
              }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault(); }} />
            <span id={heading + '-name-hint'} className="text-xs text-[var(--muted)]">{t.nameHint}</span>
          </Field>
        </div>
        <div className="roles-editor-permission-card ui-panel">
          <h2 id={heading + '-permissions'} className="roles-editor-section-title">{t.permissions}</h2>
          <fieldset className="roles-permissions" disabled={saving} aria-labelledby={heading + '-permissions'}>
            <RolePermissionPicker {...{ locale, selected }} permissions={catalog.permissions}
              onChange={updatePermission} labelledBy={heading + '-permissions'}/>
          </fieldset>
        </div>
      </div>
      <div className="roles-editor-actions">
        <output className="roles-editor-total" aria-live="polite">{t.totalPermissionSelection(selected.size)}
          {role && <small>{t.deltaSelected(added.length, removed.length)}</small>}
        </output>
        <div className="roles-editor-buttons"><Button variant="secondary" onClick={close} disabled={saving}>{t.cancel}</Button>
          {stale ? <Button ref={reviewButton} type="button" onClick={onReload ?? close}>{t.reloadRoles}</Button>
            : <Button ref={reviewButton} type="submit" disabled={!valid || (role !== undefined && !dirty)}>{reviewTitle}</Button>}
        </div>
      </div>
    </form>
    <Dialog open={step !== undefined} onOpenChange={(open) => { if (!open && !saving) setStep(undefined); }}>
      <DialogContent placement="responsive" size="proof"
        onOpenAutoFocus={(event) => { event.preventDefault(); dialogAnchor.current?.focus({ preventScroll: true }); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); reviewButton.current?.focus({ preventScroll: true }); }}
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => { if (saving) event.preventDefault(); }}>
        <DialogHeader title={step === 'verify' ? t.verifyRoleIdentity : reviewTitle} closeLabel={t.closeRoleDialog}/>
        <div className="roles-review-content">
          <DialogDescription ref={dialogAnchor} tabIndex={-1}>
            <strong>{name}</strong>{scope ? ` · ${scope}` : ''}
          </DialogDescription>
          {step === 'review' ? <>
            {role && name !== role.name && <p className="roles-review-rename">
              <strong>{t.roleNameChange}: </strong>{role.name} → {name}
            </p>}
            {added.length === 0 && removed.length === 0 && <p>{role ? t.noPermissionChange : t.emptyRoleReview}</p>}
            <RolePermissionDiff locale={locale} permissions={added} heading={t.roleAdded}/>
            <RolePermissionDiff locale={locale} permissions={removed} heading={t.roleRemoved}/>
            <p className="roles-review-note">{t.roleReviewScopeNote}</p>
            <div className="roles-review-actions" data-slot="dialog-footer">
              <Button variant="secondary" onClick={() => setStep(undefined)}>{t.backToEditing}</Button>
              <Button onClick={() => setStep('verify')}>{t.continueToVerify}</Button>
            </div>
          </> : step === 'verify' && <form className="roles-review-proof" onSubmit={submit}>
            <p className="roles-review-note">{t.verifyRoleDescription}</p>
            {!stale && <>
              <div className="grid gap-1">
                <label htmlFor={heading + '-password'}>{t.password}</label>
                <PasswordInput id={heading + '-password'} locale={locale} name="password" autoComplete="current-password" required disabled={saving}/>
              </div>
              {totp && <label className="grid gap-1"><span>{t.totp}</span><input className="ui-input" name="totp_code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={saving}/></label>}
            </>}
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <div className="roles-review-actions" data-slot="dialog-footer">
              <Button variant="secondary" onClick={() => setStep(stale ? undefined : 'review')} disabled={saving}>{stale ? t.backToEditing : reviewTitle}</Button>
              {stale ? <Button onClick={onReload ?? close}>{t.reloadRoles}</Button>
                : <Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button>}
            </div>
          </form>}
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}

function RolePermissionDiff({ locale, permissions, heading }: { locale: Locale; permissions: readonly string[]; heading: string }) {
  if (permissions.length === 0) return null;
  return <div className="roles-review-diff">
    <h3>{heading}</h3>
    <ul>{groupRolePermissions(locale, permissions).flatMap(({ options }) =>
      options.map(({ id, label }) => <li key={id}>{label}</li>))}</ul>
  </div>;
}

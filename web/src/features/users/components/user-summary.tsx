import { useCallback, useContext, useEffect, useState, useSyncExternalStore, type Ref } from 'react';
import { Badge } from '@/components/ui/badge';
import { KeyRoundIcon, MailIcon, ShieldCheckIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { directoryUi, roleAssignmentCopy, usersDirectoryCopy } from '@/locales/users';
import { directoryColumnLabels, type HiddenDirectoryColumns } from '../lib/directory-columns';
import type { DirectoryRole, DirectoryUser } from '../api/users-api';

import { DirectoryTimestamp, formatDirectoryRelative, useDirectoryTimestampFormat } from '../lib/directory-timestamps';
import type { DisplayPresence } from '../lib/directory-presence-store';
import { UserDirectoryPresenceContext } from '../user-directory-presence-context';

function AvatarLastSeen({ locale, state, seen }: { locale: Locale; state: 'offline' | 'unknown'; seen: Date }) {
  const [open, setOpen] = useState(false);
  const format = useDirectoryTimestampFormat(locale);
  const copy = directoryUi[locale];
  const status = copy.presence[state];
  const relative = copy.lastSeen(formatDirectoryRelative(seen, format.relative));
  const exact = format.absolute.format(seen);
  return <Tooltip open={open} onOpenChange={setOpen}>
    <TooltipTrigger asChild><button type="button" className="users-avatar-presence-detail"
      aria-label={status + '. ' + relative} aria-description={exact}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      }}>
      <span aria-hidden="true" data-presence={state} />
    </button></TooltipTrigger>
    <TooltipContent surface="panel" side="top" align="end" sideOffset={6} collisionPadding={8} aria-label={exact}>
      <span className="block font-semibold">{status}</span>
      <span className="block">{relative}</span>
      <time className="block" dateTime={seen.toISOString()}>{exact}</time>
    </TooltipContent>
  </Tooltip>;
}

function PressablePresenceDot({ state, label }: { state: DisplayPresence; label: string }) {
  const [open, setOpen] = useState(false);
  return <Tooltip open={open} onOpenChange={setOpen}>
    <TooltipTrigger asChild><button type="button" className="users-avatar-presence-detail" aria-label={label}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true); }}>
      <span aria-hidden="true" data-presence={state} />
    </button></TooltipTrigger>
    <TooltipContent surface="panel" side="top" align="end" sideOffset={6} collisionPadding={8}>{label}</TooltipContent>
  </Tooltip>;
}

export function UserAvatar({ name, locale, presence, lastSeenAt, observe, pressablePresence }: { pressablePresence?: boolean; observe?: Ref<HTMLSpanElement>; name: string; locale: Locale; presence?: DisplayPresence; lastSeenAt?: string | null }) {
  const initials = name.trim().split(/\s+/u).slice(0, 2).map((word) => Array.from(word)[0]?.toLocaleUpperCase(locale)).join('');
  const label = presence && directoryUi[locale].presence[presence];
  const observed = typeof lastSeenAt === 'string' ? Date.parse(lastSeenAt) : NaN;
  const showHistory = presence !== 'online' && presence !== 'idle' && Number.isFinite(observed) && observed <= Date.now();
  return <span className="users-avatar" ref={observe}><span aria-hidden="true">{initials || '?'}</span>
    {showHistory ? <AvatarLastSeen locale={locale} state={presence === 'offline' ? 'offline' : 'unknown'} seen={new Date(observed)} /> : pressablePresence && presence && label ? <PressablePresenceDot state={presence} label={label} /> : presence && <Tooltip>
      <TooltipTrigger asChild><span role="img" tabIndex={0} aria-label={label} data-presence={presence} /></TooltipTrigger>
      <TooltipContent surface="panel" side="top" align="end" sideOffset={6} collisionPadding={8}>{label}</TooltipContent>
    </Tooltip>}
  </span>;
}

export function DirectoryPresenceAvatar({ user, locale }: { user: DirectoryUser; locale: Locale }) {
  const store = useContext(UserDirectoryPresenceContext);
  const { id, presence, last_seen_at } = user;
  const subscribe = useCallback((notify: () => void) => store?.subscribe(id, notify) ?? (() => {}), [store, id]);
  const read = useCallback(() => store?.read(id), [store, id]);
  const snapshot = useSyncExternalStore(subscribe, read, () => undefined);
  const observe = useCallback((node: HTMLSpanElement | null) => node ? store?.observe(id, node) : undefined, [store, id]);
  useEffect(() => { store?.seed({ id, presence, last_seen_at }); }, [store, id, presence, last_seen_at]);
  return <UserAvatar name={user.name} locale={locale} presence={snapshot?.state}
    lastSeenAt={snapshot ? snapshot.lastSeenAt : last_seen_at} observe={observe} />;
}

export function UserIdentity({ user, locale }: { user: DirectoryUser; locale: Locale }) {
  return <span className="users-identity">
    <DirectoryPresenceAvatar {...{ user, locale }} />
    <span className="users-identity-label">
      <strong className="users-table-text" title={user.name}>{user.name}</strong>
      <span className="users-identity-meta">
        <span className="users-table-text" title={user.email}>{user.email}</span>
      </span>
    </span>
  </span>;
}

export function directoryRoleLabel(role: DirectoryRole, locale: Locale) {
  const t = roleAssignmentCopy[locale];
  return { 'super-admin': t.superAdmin, 'app-admin': t.appAdmin,
    admin: usersDirectoryCopy[locale].admin, user: locale === 'id' ? 'Pengguna' : 'User' }[role];
}

export function roleLabel(user: DirectoryUser, locale: Locale) {
  return directoryRoleLabel(user.platform_role ?? (user.is_admin ? 'admin' : 'user'), locale);
}

export function AccountStatus({ user, locale }: { user: DirectoryUser; locale: Locale }) {
  const t = usersDirectoryCopy[locale];
  const status = user.requires_setup ? 'setup' : user.is_disabled ? 'disabled' : 'active';
  const label = status === 'setup' ? t.setupRequired : status === 'disabled' ? t.disabled : t.active;
  return <Badge variant={status === 'disabled' ? 'destructive' : status === 'active' ? 'outline' : 'secondary'} className="users-status" data-status={status}>{label}</Badge>;
}

export function UserSecurity({ user, locale, labelled = false }: { user: DirectoryUser; locale: Locale; labelled?: boolean }) {
  const ui = directoryUi[locale];
  const data = user.security;
  if (!data) return labelled ? <span className="ui-muted">{ui.securityUnknown}</span> : <span aria-label={ui.securityUnknown}>—</span>;
  const indicators = [
    [MailIcon, data.email_verified, ui.emailVerified, ui.emailNotVerified],
    [KeyRoundIcon, data.passkey_configured, ui.passkeySet, ui.passkeyUnset],
    [ShieldCheckIcon, data.totp_configured, ui.totpSet, ui.totpUnset],
  ] as const;
  return <span className="users-security" data-labelled={labelled || undefined}>
    {indicators.map(([Icon, active, on, off]) => {
      if (typeof active !== 'boolean') return null;
      const label = active ? on : off;
      return labelled
        ? <span key={on} className="users-security-labelled"><span className="users-security-icon" data-verified={active}><Icon size={15} aria-hidden="true" /></span>{label}</span>
        : <Tooltip key={on}>
          <TooltipTrigger asChild><span tabIndex={0} className="users-security-icon" data-verified={active} role="img" aria-label={label}><Icon size={15} aria-hidden="true" /></span></TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>;
    })}
  </span>;
}

export function UserDetails({ user, locale, labelled = false, showStatus = true, hiddenColumns }: { user: DirectoryUser; locale: Locale; labelled?: boolean; showStatus?: boolean; hiddenColumns?: HiddenDirectoryColumns }) {
  const t = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const format = useDirectoryTimestampFormat(locale);
  const fields = directoryColumnLabels(locale);
  return <dl className="users-details">
    {labelled && <div><dt>{t.email}</dt><dd>{user.email}</dd></div>}
    {!hiddenColumns?.has('role') && <div><dt>{t.role}</dt><dd><span className="users-role">{roleLabel(user, locale)}</span></dd></div>}
    {!hiddenColumns?.has('teams') && user.teams !== undefined && <div><dt>{ui.teams}</dt><dd>{user.teams.map((team) => team.name).join(', ') || ui.noTeam}</dd></div>}
    {!hiddenColumns?.has('security') && <div><dt>{ui.security}</dt><dd><UserSecurity user={user} locale={locale} labelled={labelled} /></dd></div>}
    {hiddenColumns && !hiddenColumns.has('last_login_at') && <div><dt>{fields.last_login_at}</dt>
      <dd><DirectoryTimestamp value={user.last_login_at} {...{ locale, format }} relative /></dd></div>}
    {hiddenColumns && !hiddenColumns.has('created_at') && <div><dt>{fields.created_at}</dt>
      <dd><DirectoryTimestamp value={user.created_at} {...{ locale, format }} /></dd></div>}
    {showStatus && <div><dt>{t.status}</dt><dd><AccountStatus user={user} locale={locale} /></dd></div>}
  </dl>;
}

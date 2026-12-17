import { KeyRoundIcon, MailIcon, ShieldCheckIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/locales';
import { directoryUi, roleAssignmentCopy, usersDirectoryCopy } from '@/locales/users';
import type { DirectoryUser } from '../api/users-api';

export type UserPresence = 'online' | 'idle' | 'offline';
export type DirectoryPresence = (id: number) => UserPresence | undefined;

const presenceLabels = {
  en: { online: 'Online', idle: 'Idle', offline: 'Offline' },
  id: { online: 'Daring', idle: 'Tidak aktif sementara', offline: 'Luring' },
} as const;

export function UserIdentity({ user, locale, getPresence }: { user: DirectoryUser; locale: Locale; getPresence?: DirectoryPresence }) {
  const initials = user.name.trim().split(/\s+/u).slice(0, 2).map((word) => Array.from(word)[0]?.toLocaleUpperCase(locale)).join('');
  const presence = getPresence?.(user.id);
  return <span className="users-identity">
    <span className="users-avatar"><span aria-hidden="true">{initials || '?'}</span>
      {presence && <Tooltip>
        <TooltipTrigger asChild><span role="img" tabIndex={0} aria-label={presenceLabels[locale][presence]} data-presence={presence} /></TooltipTrigger>
        <TooltipContent>{presenceLabels[locale][presence]}</TooltipContent>
      </Tooltip>}
    </span>
    <span className="users-identity-label">
      <strong className="users-table-text" title={user.name}>{user.name}</strong>
      <span className="users-identity-meta">
        <span className="users-table-text" title={user.email}>{user.email}</span>
        {user.is_disabled && <AccountStatus user={user} locale={locale} />}
      </span>
    </span>
  </span>;
}

export function roleLabel(user: DirectoryUser, locale: Locale) {
  const t = roleAssignmentCopy[locale];
  return user.platform_role === 'super-admin' ? t.superAdmin : user.platform_role === 'app-admin' ? t.appAdmin
    : user.is_admin ? usersDirectoryCopy[locale].admin : (locale === 'id' ? 'Pengguna' : 'User');
}

export function AccountStatus({ user, locale }: { user: DirectoryUser; locale: Locale }) {
  const t = usersDirectoryCopy[locale];
  const status = user.requires_setup ? 'setup' : user.is_disabled ? 'disabled' : 'active';
  const label = status === 'setup' ? t.setupRequired : status === 'disabled' ? t.disabled : t.active;
  return <span className="users-status" data-status={status}>{label}</span>;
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

export function UserDetails({ user, locale, labelled = false }: { user: DirectoryUser; locale: Locale; labelled?: boolean }) {
  const t = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  return <dl className="users-details">
    {labelled && <div><dt>{t.email}</dt><dd>{user.email}</dd></div>}
    <div><dt>{t.role}</dt><dd><span className="users-role">{roleLabel(user, locale)}</span></dd></div>
    {user.teams !== undefined && <div><dt>{ui.teams}</dt><dd>{user.teams.map((team) => team.name).join(', ') || ui.noTeam}</dd></div>}
    <div><dt>{ui.security}</dt><dd><UserSecurity user={user} locale={locale} labelled={labelled} /></dd></div>
    <div><dt>{t.status}</dt><dd><AccountStatus user={user} locale={locale} /></dd></div>
  </dl>;
}

import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { UserExportColumn } from '../api/users-exports-api';

export const optionalDirectoryColumns = ['status', 'role', 'teams', 'security', 'last_login_at', 'created_at'] as const;
export type OptionalDirectoryColumn = typeof optionalDirectoryColumns[number];
export const defaultHiddenDirectoryColumns: ReadonlySet<OptionalDirectoryColumn> = new Set(['last_login_at', 'created_at']);
export type HiddenDirectoryColumns = ReadonlySet<OptionalDirectoryColumn>;

export function isOptionalDirectoryColumn(id: string): id is OptionalDirectoryColumn {
  return optionalDirectoryColumns.some((column) => column === id);
}

export function directoryColumnLabels(locale: Locale) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  return {
    status: copy.status, role: ui.applicationRole, teams: ui.teams, security: ui.security,
    last_login_at: ui.lastLogin, created_at: ui.accountCreated,
  } satisfies Record<OptionalDirectoryColumn, string>;
}

export function directoryExportColumns(hidden: HiddenDirectoryColumns): UserExportColumn[] {
  const columns: UserExportColumn[] = ['name'];
  if (!hidden.has('status')) columns.push('account_status');
  if (!hidden.has('role')) columns.push('application_role');
  if (!hidden.has('last_login_at')) columns.push('last_login_at');
  if (!hidden.has('created_at')) columns.push('created_at');
  return columns;
}

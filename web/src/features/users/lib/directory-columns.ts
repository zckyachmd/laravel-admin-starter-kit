import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import type { UserExportColumn } from '../api/users-exports-api';

export const optionalDirectoryColumns = ['status', 'role', 'teams', 'security'] as const;
export type OptionalDirectoryColumn = typeof optionalDirectoryColumns[number];
export type HiddenDirectoryColumns = ReadonlySet<OptionalDirectoryColumn>;

export function isOptionalDirectoryColumn(id: string): id is OptionalDirectoryColumn {
  return optionalDirectoryColumns.some((column) => column === id);
}

export function directoryColumnLabels(locale: Locale) {
  const ui = directoryUi[locale];
  const copy = usersDirectoryCopy[locale];
  return {
    status: copy.status, role: ui.applicationRole, teams: ui.teams, security: ui.security,
  } satisfies Record<OptionalDirectoryColumn, string>;
}

export function directoryExportColumns(hidden: HiddenDirectoryColumns): UserExportColumn[] {
  const columns: UserExportColumn[] = ['name'];
  if (!hidden.has('status')) columns.push('account_status');
  if (!hidden.has('role')) columns.push('application_role');
  return columns;
}

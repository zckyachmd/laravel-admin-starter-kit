import type { Locale } from './index';
import * as en from './en/users';
import * as id from './id/users';

export const usersDirectoryCopy = { en: en.usersDirectoryCopy, id: id.usersDirectoryCopy };
export const accessCatalogCopy = { en: en.accessCatalogCopy, id: id.accessCatalogCopy };
export const roleAssignmentCopy = { en: en.roleAssignmentCopy, id: id.roleAssignmentCopy } satisfies Record<Locale, Record<string, string | ((role: string) => string)>>;
export const roleAssignmentLabel = { en: en.roleAssignmentLabel, id: id.roleAssignmentLabel };
export const roleManagementCopy = { en: en.roleManagementCopy, id: id.roleManagementCopy };
export const statusHistoryCopy = { en: en.statusHistoryCopy, id: id.statusHistoryCopy };
export const statusHistoryLabel = { en: en.statusHistoryLabel, id: id.statusHistoryLabel };
export const usersTitle = { en: en.usersTitle, id: id.usersTitle };
export const directoryUi = { en: en.directoryUi, id: id.directoryUi };
export const directoryPagingCopy = { en: en.directoryPagingCopy, id: id.directoryPagingCopy };

export const usersDirectoryCopy = {
  title: 'User Directory', search: 'Search by name or email', searchPlaceholder: 'Name or email', status: 'Status', all: 'All statuses',
  apply: 'Apply filters', name: 'Name', email: 'Email', role: 'Role', admin: 'Admin', member: 'Member',
  active: 'Active', setupRequired: 'Setup required', disabled: 'Disabled', loading: 'Loading users…', empty: 'No users found.',
  emptyDirectoryTitle: 'No accounts to display', emptyDirectoryDetail: 'Accounts you can manage will appear here.',
  emptyFilteredDetail: 'Try another name or email, or remove filters.',
  emptyPageTitle: 'No users on this page', emptyPageDetail: 'Go to the first page to continue browsing.',
  emptyShowAll: 'Show all users', emptyFirstPage: 'Go to first page',
  failed: 'We couldn’t load the user directory.', retry: 'Try again', pages: 'User directory pages',
  activate: 'Activate', deactivate: 'Deactivate', cancel: 'Cancel', confirm: 'Confirm',
  confirmActivate: (name: string) => `Activate ${name}?`,
  confirmDeactivate: (name: string) => `Deactivate ${name}? This will end all their active sessions.`,
  saving: 'Updating account status…', saved: 'Account status updated.', reload: 'Reload users',
  protected: 'Administrator accounts are protected. Reload the directory to see the current account details.',
  unavailable: 'Changing account status requires database sessions on the application connection.',
  updateFailed: 'We couldn’t confirm the status change. Try again or reload the directory.',
  previous: 'Previous', next: 'Next', page: (current: string, last: string) => `Page ${current} of ${last}`,
};

export const accessCatalogCopy = {
  title: 'Role access', description: 'Check whether the baseline Admin role can sign in and open the workspace. Manage role definitions and assignments separately.',
  role: 'Role', admin: 'Admin', signIn: 'Sign in', adminAccess: 'Access the Portal',
  yes: 'Allowed', no: 'Not allowed', loading: 'Checking access…', failed: 'Could not load role access.', retry: 'Try again',
};

export const roleAssignmentCopy = {
  title: 'Manage access', scope: 'Access scope', application: 'Application', team: 'Team',
  superAdmin: 'Super Admin', appAdmin: 'App Admin', noPlatformRole: 'No application role.',
  protectedRole: 'Application roles are changed by the deployment operator, not from this screen.', note: 'A custom role does not give this member access to the Portal. A member can have one custom role.',
  refreshFailed: 'The change was saved, but the updated roles could not be loaded. Retry to refresh the list.',
  loading: 'Loading roles…', empty: 'No custom roles are available.', assigned: 'Assigned', unavailableRole: 'Cannot be assigned',
  assign: 'Assign', remove: 'Remove', close: 'Close', cancel: 'Cancel', retry: 'Reload roles', saved: 'Assignment updated.',
  assignPrompt: (role: string) => `Assign ${role} to this member?`, removePrompt: (role: string) => `Remove ${role} from this member?`,
  password: 'Confirm your current password', totp: 'Authenticator code', saving: 'Saving…',
  forbidden: 'You do not have permission to manage this member’s custom role.',
  unavailable: 'Custom roles are not available for this member.',
  stale: 'Your form security check expired. Enter your password and try again.',
  conflict: 'The account or role assignment changed. Reload the list before trying again.',
  invalidPassword: 'Enter your current password again.',
  invalidTotp: 'Enter a fresh six-digit authenticator code and your password.',
  failed: 'Could not confirm the member’s roles. Reload the list before trying again.',
};

export const roleAssignmentLabel = roleAssignmentCopy.title;

export const roleManagementCopy = {
  permissionDetails: 'Permission details', permissionCount: (count: number) => String(count) + (count === 1 ? ' permission' : ' permissions'),
  title: 'Role definitions', description: 'Define permission sets here. This does not assign roles to users.',
  add: 'Add custom role', edit: 'Edit', editRole: 'Edit custom role', system: 'System role · read only',
  custom: 'Custom role', noPermissions: 'No permissions', empty: 'No role definitions.', loading: 'Loading role definitions…',
  failed: 'Role definitions could not be loaded.', retry: 'Try again', success: 'Role saved.', cancel: 'Cancel',
  name: 'Role name', nameHint: 'Use lowercase letters, digits, hyphens or periods, e.g. content-reviewer.', permissions: 'Permissions', password: 'Confirm your current password',
  indexTitle: 'Roles',
  appScope: 'Application roles',
  teamScope: 'Team roles',
  builtIns: 'Built-in',
  customRoles: 'Custom',
  protectedRole: 'Protected',
  searchRoles: 'Search roles',
  searchPage: 'Search roles on this page',
  clearSearch: 'Clear role search',
  backToRoles: 'All roles',
  noMatches: 'No roles match your search.',
  editPermissions: 'Edit permissions',
  previous: 'Previous',
  next: 'Next',
  permissionSelection: (count: number, total: number) => `${count} of ${total} selected`,
  totp: 'Authenticator code', save: 'Save role', saving: 'Saving…', denied: 'You no longer have permission to save roles.',
  invalid: 'Review the role name and selected permissions.', invalidPassword: 'Enter your current password again.',
  invalidTotp: 'Enter a fresh six-digit authenticator code and your password.', unavailable: 'Could not save the role. Try again.',
  staleForm: 'Your session is still active. Re-enter your confirmation and save again.',
  staleRole: 'This role changed after you opened it. Reload the role list before editing again.', reloadRoles: 'Reload role list',
  immutable: 'Your account changed or this role cannot be edited. Close the editor and review the current role list.',
};

export const statusHistoryLabel = 'History';

export const usersTitle = 'Users';

export const directoryUi = {
  updating: 'Updating…',
  rolesFilter: 'Roles', allRoles: 'All roles', lastLogin: 'Last login', accountCreated: 'Account created', notRecorded: 'Not recorded',
  lastSeen: (relative: string) => 'Last seen ' + relative,
  presence: { online: 'Online', idle: 'Idle', offline: 'Offline', unknown: 'Presence unavailable' },
  accountHistory: 'Account history', teamMemberships: 'Team memberships',
  manageRoles: 'Manage roles', requestVerification: 'Send verification',
  description: 'Find an account, manage access, or help someone sign in.', total: 'Total accounts', teams: 'Teams', allTeams: 'All teams', security: 'Security', action: 'Actions',
  columns: 'Columns', tableColumns: 'Table columns', applicationRole: 'Application role',
  sortAscending: 'Sort ascending', sortDescending: 'Sort descending',
  rowsPerPage: 'Rows per page', allStatuses: 'All statuses',
  metricInfo: (label: string) => 'About ' + label,
  activeMetricHint: 'Account setup is complete and the account is enabled. This is not online presence.',
  disabledMetricHint: 'Sign-in is blocked until an admin reactivates the account.',
  filters: 'Filter', filterTitle: 'Directory filters',
  clear: 'Reset',
  activeFilters: 'Active filters', removeFilter: (label: string) => 'Remove filter: ' + label,
  clearFilters: 'Clear filters',
  details: 'View details', show: 'Show details', hide: 'Hide details', close: 'Close', reasonCategory: 'Reason category', chooseReason: 'Select a category',
  reasonDetail: 'Reason', reasonHint: 'Saved in Audit Trail. Do not include passwords or codes.', reasonMissing: 'Enter a reason to continue.',
  categoryMissing: 'Select a valid reason category.', refreshAfterConflict: 'Refresh directory',
  changeConflict: 'The account changed. Check the latest status before trying again.',
  changeForbidden: 'You no longer have permission to change this account.', changeExpired: 'The form expired. Close it and open it again.',
  changeUncertain: 'The change could not be confirmed. Check the current status before trying again.',
  statusChangeScope: 'Application-wide change',
  activateDetails: 'The user can sign in again. Previous sessions are not restored.',
  deactivateDetails: 'Active sessions end. The user cannot sign in until the account is reactivated.',
  emailVerified: 'Email verified', emailNotVerified: 'Email not verified', passkeySet: 'Passkey set up', passkeyUnset: 'No passkey set up',
  totpSet: 'Two-factor authentication enabled', totpUnset: 'Two-factor authentication not enabled', securityUnknown: 'Security details not available',
  noRole: 'No app role', noTeam: 'No team', rowLabel: (name: string) => 'Actions for ' + name,
  results: (value: string, count: number) => `${value} ${count === 1 ? 'result' : 'results'}`, range: (first: string, last: string, total: string) => `Showing ${first}–${last} of ${total}`,
  reasons: { policy: 'Policy or access change', security: 'Account security', account_recovery: 'Account recovery', account_verification: 'Account verification', administrative: 'Administrative', other: 'Other' },
} as const;

export const directoryPagingCopy = { restart: 'Reload from first results', waitToRetry: 'Wait to retry', more: 'Load more', loading: 'Loading more users…', retry: 'Try again', end: 'All results loaded', first: 'First page', last: 'Last page', jump: 'Go to page', of: 'of', clearQuery: 'Clear search' };

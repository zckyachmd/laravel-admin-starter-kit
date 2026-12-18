export const teamAdmissionCopy = {
  candidateSearch: 'Search registered accounts', candidateMinimum: 'Type at least 3 characters.', candidateLoading: 'Searching eligible accounts…', candidateEmpty: 'No eligible accounts match.', candidateFailed: 'Could not search eligible accounts.', changeCandidate: 'Change account',
  capabilitiesFailed: 'Couldn’t load team admission options.', retry: 'Try again',
  invite: { title: 'Invite member', description: 'Invite someone who already has an active account. They must accept to join; no role is assigned.', done: 'Invitation request received. Eligible accounts will receive an email.' },
  add: { title: 'Add directly', description: 'Add a registered user to this team without waiting for acceptance. Assign a role separately.', done: 'Team membership is active. No role was assigned.' },
  email: 'Registered email', password: 'Your password', code: 'Authenticator code', cancel: 'Cancel', busy: 'Submitting…',
  unavailable: 'This action is no longer available.', target: 'This account is not eligible to join this team.',
  invalid: 'Check the email and your verification details.', failed: 'Could not complete the request. Try again.',
} as const;

export const teamSwitcherCopy = {
  title: 'Switch team', back: 'Back to menu', choose: 'Choose team', teams: 'Teams', instanceHelp: 'Application-wide access', switching: 'Switching…', help: 'Only workspaces you can access are shown.',
  instance: 'Application', readOnly: 'Read only', none: 'No active team', active: 'Active team', unavailable: 'This team is no longer available. Refresh the page to check your access.',
  failed: 'Couldn’t switch workspace', unchanged: 'Your current workspace is still active.', changed: 'Workspace switched', retry: 'Try again',
} as const;

export const teamDirectoryCopy = { backToTeams: 'All teams', sectionsLoading: 'Loading team section…', requestsDescription: 'Review requests to join this team.', rosterDescription: 'View the people in this team.',  teamAdmin: 'Team admin', sections: 'Team sections', membersSection: 'Members', description: 'Manage membership and access for this team.', roles: 'Team roles', noRole: 'No team role', joined: 'Joined', actions: 'Member actions', retry: 'Try again', end: 'End of member list', noMembers: 'This team has no members yet.', title: 'Team members', readOnly: 'Read-only access', search: 'Search members', apply: 'Search', waiting: 'Loading members…', unavailable: 'This team directory is unavailable.',
  empty: 'No matching members.', previous: 'Previous', next: 'Next', name: 'Name', email: 'Email', export: 'Download team directory' } as const;

export const teamIndexCopy = {
  summary: 'Team summary', summaryDescription: 'Read-only overview of this team.',
  copyLink: 'Copy team link', linkCopied: 'Team link copied.', linkCopyFailed: 'Could not copy the team link.', requests: 'Access requests',
  metricInfo: (label: string) => `About ${label}`, activeMetricHint: 'Active teams can be opened as workspaces by people with access.', archivedMetricHint: 'Archived teams remain in the directory but can no longer be opened as workspaces.',
  title: 'Teams', description: 'Find a team, see who owns it, and manage access.',
  create: 'Create team', createDescription: 'Give the team a name and an optional description. You’ll become its owner and team admin.',
  name: 'Team', nameField: 'Team name', descriptionField: 'Description (optional)',
  total: 'Total teams', active: 'Active', archived: 'Archived', owner: 'Owner', members: 'Members', status: 'Status',
  allStatuses: 'All statuses', search: 'Search team or owner', clearSearch: 'Clear search', clearFilters: 'Clear filters',
  noOwner: 'No owner', actions: (team: string) => `Actions for ${team}`, activity: 'Activity', audit: 'Audit trail',
  invitations: 'Invitations',
  sortMenu: 'Sort', sort: (label: string, descending: boolean) => `Sort by ${label}, ${descending ? 'descending' : 'ascending'}`,
  empty: 'No teams yet.', noMatches: 'No teams match your search or filters.', unavailable: 'Try again to reload the directory.',
  noMatchesTitle: 'No teams found', emptyDescription: 'Teams will appear here once they are created.', showAll: 'Show all teams', unavailableTitle: 'Could not load teams',
  denied: 'You do not have access to this team directory.', retry: 'Try again', loading: 'Loading teams…',
  previous: 'Previous page', next: 'Next page', page: (page: string, last: string) => `Page ${page} of ${last}`,
  close: 'Close', cancel: 'Cancel', created: 'Team created.', createFailed: 'The team could not be created.',
  invalid: 'Check the team name and description, then try again.', openFailed: 'This workspace could not be opened.',
};

export const teamOwnershipCopy = {
  actions: 'Team actions', transfer: 'Transfer ownership', accept: 'Accept ownership', search: 'Search eligible team members',
  choose: 'Choose a team member. They must accept before ownership changes.', review: 'Review transfer',
  confirm: 'Confirm ownership transfer', confirmCopy: 'Check the owner and recipient. There is no change until the recipient accepts.',
  acceptCopy: 'Accept responsibility for this team. The current owner remains owner until you confirm.',
  owner: 'Current owner', recipient: 'Recipient', pending: 'Pending acceptance', expires: 'Expires',
  empty: 'No matching team members.', loading: 'Searching team members…', failedSearch: 'Could not search team members.',
  confirmName: (team: string) => `Type ${team} to confirm`, back: 'Back', submit: 'Send transfer request',
  invalid: 'Check the recipient and your verification details.', unavailable: 'This transfer is no longer available.',
  failed: 'Could not complete the transfer request.', sent: 'Ownership transfer requested.', accepted: 'Ownership transferred.',
};

export const teamRosterCopy = {'search': 'Search name or email', 'status': 'Account status', 'role': 'Team role', 'active': 'Active', 'disabled': 'Disabled', 'setup': 'Setup required', 'member': 'Member', 'columns': 'Columns', 'export': 'Export', 'csv': 'Export CSV', 'xlsx': 'Export XLSX', 'clearFilters': 'Clear filters', 'sort': 'Sort'} as const;

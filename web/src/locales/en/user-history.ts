export const userHistoryCopy = {
  teams: 'Teams', teamMemberAdded: 'Member added',
  directory: 'User Directory', security: 'Security',
  disabled: 'Account disabled', enabled: 'Account reactivated', statusChanged: 'Account status changed',
  sessionsEnded: 'All sessions ended', verificationRequested: 'Email verification requested',
  when: 'When', actor: 'By', account: 'Affected account', email: 'Email', reason: 'Reason', outcome: 'Outcome',
  changes: 'Changes', accountStatus: 'Account status', close: 'Close', closeDetails: 'Close event details',
  before: 'Before', after: 'After', unknownActor: 'Unavailable', retry: 'Try again', missing: 'This user no longer exists.',
  loading: 'Loading history…', empty: 'No events recorded for this account.',
  failed: 'We couldn’t load history.', expired: 'Reload history to continue.', restart: 'Reload history',
  load: 'Load more', end: 'End of history',
  sessionCount: (count: number) => count === 1 ? '1 active session was signed out.' : `${new Intl.NumberFormat('en').format(count)} active sessions were signed out.`,
};

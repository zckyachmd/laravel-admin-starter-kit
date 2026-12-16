export const teamAdmissionCopy = {
  capabilitiesFailed: 'Couldn’t load team admission options.', retry: 'Try again',
  invite: { title: 'Invite member', description: 'Invite someone who already has an active account. They must accept to join; no role is assigned.', done: 'Invitation request received. Eligible accounts will receive an email.' },
  add: { title: 'Add directly', description: 'Add a registered user to this team without waiting for acceptance. Assign a role separately.', done: 'Team membership is active. No role was assigned.' },
  email: 'Registered email', password: 'Your password', code: 'Authenticator code', cancel: 'Cancel', busy: 'Submitting…',
  unavailable: 'This action is no longer available.', target: 'This account is not eligible to join this team.',
  invalid: 'Check the email and your verification details.', failed: 'Could not complete the request. Try again.',
} as const;

export const teamSwitcherCopy = {
  title: 'Switch team', back: 'Back to menu', workspace: 'Workspace', teams: 'Teams', instanceHelp: 'Application-wide access', switching: 'Switching…', help: 'Only workspaces you can access are shown.',
  instance: 'Application', readOnly: 'Read only', none: 'No active team', active: 'Active team', unavailable: 'This team is no longer available. Refresh the page to check your access.',
  failed: 'Couldn’t switch workspace', unchanged: 'Your current workspace is still active.', changed: 'Workspace switched', retry: 'Try again',
} as const;

export const teamDirectoryCopy = { title: 'Team members', readOnly: 'Read-only access', search: 'Search members', apply: 'Search', waiting: 'Loading members…', unavailable: 'This team directory is unavailable.',
  empty: 'No matching members.', previous: 'Previous', next: 'Next', name: 'Name', email: 'Email', export: 'Download team directory' } as const;

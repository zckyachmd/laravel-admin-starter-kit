export const settingsCopy = {
  title: 'Instance Settings', description: 'Choose which capabilities admins can use. Deployment configuration sets what can be enabled here.',
  membership: 'Membership admission',
  membershipHelp: 'Choose how members are added across all teams.',
  membershipDirect: 'Add directly',
  membershipInvite: 'Invite member',
  membershipNone: 'No method selected',
  membershipUnavailable: 'Unavailable',
  proofHint: 'Confirm with your current password to apply the changes below.',
  unavailable: 'Unavailable on this deployment.', on: 'On', off: 'Off', loading: 'Loading instance settings…',
  save: 'Review changes', proof: 'Confirm settings changes', password: 'Confirm your current password', totp: 'Authenticator code',
  submit: 'Save changes', saving: 'Saving…', cancel: 'Cancel', retry: 'Reload settings', done: 'Settings saved.',
  forbidden: 'You do not have permission to manage instance settings.',
  unavailablePage: 'Instance Settings are unavailable on this deployment.',
  failed: 'Could not load instance settings. Try again.',
  writeFailed: 'The change could not be confirmed. Reload settings to see what is saved.',
  conflict: 'These settings cannot be saved together or availability changed. Reload settings and review your changes.',
  stale: 'The security check expired. Re-enter your credentials before retrying.',
  badPassword: 'Enter your current password again.',
  badTotp: 'Enter a fresh six-digit authenticator code and your password.',
} as const;

export const settingsTitle = settingsCopy.title;

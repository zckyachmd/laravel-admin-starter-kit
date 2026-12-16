import { settingsTitle } from './settings';

export const workspaceToolsCopy = {
  command: 'Search commands', commandHint: 'Find a Portal page or menu section.', query: 'Search page names',
  placeholder: 'Search pages…', clear: 'Clear search', close: 'Close', pages: 'Pages', suggestions: 'Try opening',
  noMatches: (query: string) => `No results for “${query}”`, noPages: 'There are no pages to open.',
  emptyHint: 'Try another term, or open a page below.', move: 'Select', open: 'Open',
  account: 'Account', accountDescription: 'Manage your profile, security, and Portal appearance.', usersGroup: 'Users', profile: 'Profile', security: 'Security', appearance: 'Appearance', roles: 'Role access',
  notifications: 'Notifications', notificationsUnavailable: 'Notifications are not active',
  notificationsHint: 'The inbox is not connected in this installation.',
  help: 'Help', serviceStatus: 'Service status',
  shortcutsHeading: 'Global keyboard shortcuts', kioskShortcut: 'Enter or exit kiosk mode',
  helpDescription: 'Learn how to use the Portal and get help.',
  topicsLabel: 'User guides', contact: 'Contact an administrator', contactDescription: 'For access issues, contact your organization’s Portal administrator. Do not share passwords or verification codes.',
  guide: [
    { title: 'Get started with the Portal', body: 'The dashboard shows shortcuts and account information. Use Search commands in the top bar to find a page.' },
    { title: 'Account and security', body: 'Open the account menu to update your profile, manage sign-in methods, and review your active devices.' },
    { title: 'Users', body: 'Open the User Directory to review accounts and see the management options available to you.' },
    { title: settingsTitle, body: 'Review the available settings. Sensitive changes require confirmation before they are saved.' },
  ],
} as const;

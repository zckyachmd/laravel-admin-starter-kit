import { settingsTitle } from './settings';

export const dashboardCopy = {
  title: 'Dashboard', description: 'An overview of your workspace and account.',
  shortcuts: 'Shortcuts', shortcutsHint: 'Pages available to your account.',
  account: 'My account', accountHint: 'Your profile and sign-in access.',
  users: 'User directory', usersHint: 'Accounts, status, and user access',
  settings: settingsTitle, settingsHint: 'Application access and preferences',
  profile: 'Profile', profileHint: 'Personal information',
  security: 'Security', securityHint: 'Sign-in methods and devices',
} as const;

export const dailyNotes = [
  'Space to think clearly and work together.',
  'Careful work helps the next person.',
  'A good question makes the next step clearer.',
  'Complex ideas get clearer when we explain them together.',
  'Good ideas deserve room to be tested.',
  'Clarity today helps with tomorrow’s decisions.',
  'Good work leaves room to understand each other.',
] as const;

export const dashboardGreeting = { morning: 'Good morning', midday: 'Good afternoon', afternoon: 'Good afternoon', night: 'Good evening' } as const;

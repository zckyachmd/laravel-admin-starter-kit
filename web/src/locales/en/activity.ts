import { settingsTitle } from './settings';

export const activityCopy = {
  title: 'Activity', description: 'Review recent module visits and selected Portal actions.',
  filter: 'Filter activity', filters: { all: 'All', actions: 'Actions', visits: 'Visits' },
  empty: { all: 'No activity to show.', actions: 'No actions recorded yet.', visits: 'No module visits recorded yet.' },
  actor: 'Actor', event: 'Activity', time: 'Time', account: 'Account', unavailableAccount: 'Account unavailable', module: 'Module', noModule: 'Not recorded',
  module_visited: 'Visited a module', modules: { dashboard: 'Dashboard', users: 'Users', account: 'Account', settings: settingsTitle, diagnostics: 'Diagnostics', help: 'Help' },
  display_name_changed: 'Updated display name', account_profile_updated: 'Updated account profile', user_activated: 'Activated a user', user_deactivated: 'Deactivated a user', user_directory_exported: 'Exported user directory',
  loading: 'Loading activity…', failed: 'Could not load activity.', forbidden: 'You do not have permission to view Portal activity.', retry: 'Try again',
  loadMore: 'Load more', loadMoreFailed: 'Could not load more activity. Try again.',
  noEventsOnPage: 'No matching activity in this batch. More results may be available.',
  cursorExpired: 'This activity list has changed. Refresh it to continue.', restart: 'Refresh activity',
};

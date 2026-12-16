export const errorPagesCopy = {
  offline: { status: 'Device offline', title: 'You’re offline', description: 'Check your Wi-Fi or mobile data. Portal will check again when your connection returns.' },
  unavailable: { status: 'Service unavailable', title: 'Could not check access', description: 'The access service did not respond. Try again in a moment.' },
  reload: { status: 'Reload required', title: 'Reload this page', description: 'The needed app version could not load. Reload the page to continue.' },
  notFound: { status: 'Link unavailable', title: 'Page not found', description: 'The link may have changed or is no longer available.' },
  disabled: { status: 'Page unavailable', title: 'This page is unavailable', description: 'You can return to the Portal and continue from there.' },
  runtime: { status: 'App error', title: 'Something went wrong', description: 'This page could not open. Try again, or contact your administrator if the problem continues.' },
  back: 'Back to start',
  retry: 'Try again',
  device: 'Device',
  service: 'Portal service',
} as const;

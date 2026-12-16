export const connectivityCopy = {
  offline: 'You’re offline. Portal will check again when your internet connection returns.',
  reconnecting: 'Connection detected. Checking server availability…',
  unreachable: 'You’re online, but the server isn’t reachable yet.',
  status: { connected: 'Online', checking: 'Checking', reconnecting: 'Checking', offline: 'Offline', unreachable: 'Unavailable' },
  services: {
    app: 'App', websocket: 'WebSocket', degraded: 'Limited',
    realtime: { connecting: 'Connecting', connected: 'Connected', unavailable: 'Unavailable' },
  },
  retry: 'Check connection',
  restored: 'Reconnected',
  screen: {
    reloadTitle: 'This page did not finish loading', reloadDescription: 'Reload the page to get the current version.', reload: 'Reload page',
    offlineTitle: 'You’re offline', offlineDescription: 'Connect this device to the internet. Portal will check access automatically when you’re back online.',
    stillOffline: 'Still offline. Check Wi-Fi or mobile data.',
    unavailableTitle: 'Could not check access', unavailableDescription: 'Portal hasn’t received a response from the access service. Try again to continue.',
    check: 'Check again', retry: 'Try again', checking: 'Checking access…',
  },
} as const;

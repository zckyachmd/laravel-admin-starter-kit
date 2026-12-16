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
    reload: 'Reload page',
    stillOffline: 'Still offline. Check Wi-Fi or mobile data.',
    check: 'Check connection', retry: 'Try again', checking: 'Checking access…',
  },
} as const;

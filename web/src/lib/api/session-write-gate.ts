let paused = false;

export function pauseWorkspaceWrites(value: boolean) {
  paused = value;
}

export function requireWorkspaceConnection() {
  if (paused || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    throw new Error('Workspace connection is not verified.');
  }
}

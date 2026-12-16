const storageKey = 'portal:reduce-motion';

export function restoreMotionPreference() {
  try {
    document.documentElement.toggleAttribute('data-reduce-motion', localStorage.getItem(storageKey) === 'true');
  } catch { /* System motion remains the default without storage. */ }
}

export function reduceMotionOnDevice() {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-reduce-motion');
}

export function setReduceMotionOnDevice(reduce: boolean) {
  document.documentElement.toggleAttribute('data-reduce-motion', reduce);
  try {
    if (reduce) localStorage.setItem(storageKey, 'true');
    else localStorage.removeItem(storageKey);
  } catch { /* The choice still applies until reload. */ }
}

export function prefersReducedMotion() {
  return reduceMotionOnDevice() || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

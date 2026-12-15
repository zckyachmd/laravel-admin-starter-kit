import { useSyncExternalStore } from 'react';

const smallScreen = '(max-width: 767px)';
function watchWidth(onChange: () => void) {
  const media = window.matchMedia?.(smallScreen);
  media?.addEventListener?.('change', onChange);
  return () => media?.removeEventListener?.('change', onChange);
}
function isMobile() {
  return window.matchMedia?.(smallScreen)?.matches ?? false;
}

export function usePortalMobile() {
  return useSyncExternalStore(watchWidth, isMobile, () => false);
}

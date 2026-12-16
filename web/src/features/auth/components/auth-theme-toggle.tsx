import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { authAppearanceCopy as enAuthAppearanceCopy } from '@/locales/en/auth-appearance';
import { authAppearanceCopy as idAuthAppearanceCopy } from '@/locales/id/auth-appearance';
import { revealTheme, themeOrigin } from '@/lib/theme-transition';

const storageKey = 'portal.auth.appearance';
const changeEvent = 'portal:auth-appearance-change';
type Theme = 'light' | 'dark';
let inactiveStorageTheme: Theme | undefined;
const systemDark = '(prefers-color-scheme: dark)';

function initialTheme(): Theme | undefined {
  if (typeof window === 'undefined') return;
  if (inactiveStorageTheme) return inactiveStorageTheme;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* System appearance still applies when storage is blocked. */ }
}

function subscribeTheme(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if ((event.key === storageKey || event.key === null) && event.storageArea === window.localStorage) {
      inactiveStorageTheme = undefined;
      listener();
    }
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(changeEvent, listener);
  };
}

function systemTheme(): Theme {
  return typeof window !== 'undefined' && window.matchMedia?.(systemDark).matches ? 'dark' : 'light';
}

function subscribeSystemTheme(listener: () => void): () => void {
  const media = window.matchMedia?.(systemDark);
  media?.addEventListener('change', listener);
  return () => media?.removeEventListener('change', listener);
}

export function AuthThemeToggle({ locale }: { locale: Locale }) {
  const theme = useSyncExternalStore(subscribeTheme, initialTheme, () => undefined);
  const preferred = useSyncExternalStore(subscribeSystemTheme, systemTheme, () => 'light');
  const current = theme ?? preferred;
  const next = current === 'dark' ? 'light' : 'dark';
  const label = (locale === 'id' ? idAuthAppearanceCopy : enAuthAppearanceCopy)[next];

  return <Button variant="secondary" className="auth-theme" aria-label={label} title={label} data-auth-theme={theme}
    onClick={(event) => void revealTheme(() => {
      try {
        localStorage.setItem(storageKey, next);
        inactiveStorageTheme = undefined;
      } catch { inactiveStorageTheme = next; }
      window.dispatchEvent(new Event(changeEvent));
    }, themeOrigin(event.currentTarget, event))}>
    <svg key={next} aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {next === 'dark' ? <path d="M20.5 13.4A8.7 8.7 0 0 1 10.6 3.5a8.8 8.8 0 1 0 9.9 9.9Z" /> : <>
        <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
      </>}
    </svg>
  </Button>;
}

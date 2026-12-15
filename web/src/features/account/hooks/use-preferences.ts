import { ApiHttpError } from '@/lib/api/errors';
import { revealTheme, type ThemeOrigin } from '@/lib/theme-transition';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { authError } from '../../auth';
import { readPreferences, savePreferences, type Preferences } from '../api/preferences-api';

export function usePreferences(expireSession: () => void, initialPreferences?: Preferences) {
  const onExpired = useRef(expireSession);
  useLayoutEffect(() => { onExpired.current = expireSession; }, [expireSession]);
  const [attempt, setAttempt] = useState(0);
  const [initial] = useState(initialPreferences);
  const [preferences, setPreferences] = useState<Preferences | undefined>(initial);
  const [optimisticTheme, setOptimisticTheme] = useState<Preferences['theme']>();
  const [loadError, setLoadError] = useState<'checkFailed' | 'forbidden' | 'limited'>();
  const write = useRef<AbortController>(null);

  useEffect(() => {
    if (attempt === 0 && initial) return;
    const controller = new AbortController();
    // Strict Mode's discarded initial setup never needs to reach the API.
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readPreferences(controller.signal).then((saved) => {
        if (!controller.signal.aborted) setPreferences(saved);
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
        else {
          const reason = authError(error, 'checkFailed');
          setLoadError(reason === 'forbidden' || reason === 'limited' ? reason : 'checkFailed');
        }
      });
    });
    return () => controller.abort();
  }, [attempt, initial]);

  useLayoutEffect(() => () => write.current?.abort(), []);

  const theme = optimisticTheme ?? preferences?.theme;
  useLayoutEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    const previous = root.getAttribute('data-portal-theme');
    root.setAttribute('data-portal-theme', theme);
    return () => {
      if (previous === null) root.removeAttribute('data-portal-theme');
      else root.setAttribute('data-portal-theme', previous);
    };
  }, [theme]);

  async function save(value: Preferences, origin?: ThemeOrigin) {
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    try {
      const system = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      const resolved = (theme: Preferences['theme'] | undefined) => theme === 'system' ? system : theme;
      // Only appearance is optimistic; locale and all other saved preferences are server-confirmed.
      const visual = origin && resolved(preferences?.theme) !== resolved(value.theme)
        ? revealTheme(() => { if (!controller.signal.aborted) setOptimisticTheme(value.theme); }, origin)
        : Promise.resolve();
      // Keep the save parallel to the reveal. Wait for paint before reconciling, even on a fast failure.
      const [result] = await Promise.allSettled([savePreferences(value, controller.signal), visual]);
      if (controller.signal.aborted) return;
      if (result.status === 'rejected') throw result.reason;

      setPreferences(result.value);
      return result.value;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
      else throw error;
    } finally {
      write.current = null;
      if (!controller.signal.aborted) setOptimisticTheme(undefined);
    }
  }

  return { preferences, theme, loadError, save, retry: () => {
    setLoadError(undefined);
    setAttempt((value) => value + 1);
  } };
}

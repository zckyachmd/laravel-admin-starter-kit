import { ApiHttpError } from '@/lib/api/errors';
import { revealTheme, type ThemeOrigin } from '@/lib/theme-transition';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { authError } from '../../auth';
import { readPreferences, savePreferences, type Preferences } from '../api/preferences-api';

type ThemeSelection = { value: Preferences['theme']; onFailure: () => void; ready: boolean };

export function usePreferences(accountId: number, expireSession: () => void, initialPreferences?: Preferences, recheckSession?: () => void) {
  const onExpired = useRef(expireSession);
  const onMismatch = useRef(recheckSession);
  useLayoutEffect(() => { onExpired.current = expireSession; onMismatch.current = recheckSession; }, [expireSession, recheckSession]);
  const [attempt, setAttempt] = useState(0);
  const [initial] = useState(initialPreferences);
  const [preferences, setPreferences] = useState<Preferences | undefined>(initial);
  const [optimisticTheme, setOptimisticTheme] = useState<Preferences['theme']>();
  const [loadError, setLoadError] = useState<'checkFailed' | 'forbidden' | 'limited'>();
  const write = useRef<AbortController>(null);
  const confirmed = useRef(initial);
  const queuedTheme = useRef<ThemeSelection | undefined>(undefined);
  const animating = useRef(false);
  const [themeAnimating, setThemeAnimating] = useState(false);
  const [themeSaving, setThemeSaving] = useState(false);

  function confirm(saved: Preferences) {
    confirmed.current = saved;
    setPreferences(saved);
  }

  useEffect(() => {
    if (attempt === 0 && initial) return;
    const controller = new AbortController();
    // Strict Mode's discarded initial setup never needs to reach the API.
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readPreferences(accountId, controller.signal).then((saved) => {
        if (!controller.signal.aborted) confirm(saved);
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
        else {
          if (error instanceof ApiHttpError && error.status === 409) onMismatch.current?.();
          const reason = authError(error, 'checkFailed');
          setLoadError(reason === 'forbidden' || reason === 'limited' ? reason : 'checkFailed');
        }
      });
    });
    return () => controller.abort();
  }, [accountId, attempt, initial]);

  useLayoutEffect(() => () => {
    queuedTheme.current = undefined;
    write.current?.abort();
  }, []);

  const theme = optimisticTheme ?? preferences?.theme;
  useLayoutEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    const previous = root.getAttribute('data-app-theme');
    root.setAttribute('data-app-theme', theme);
    return () => {
      if (previous === null) root.removeAttribute('data-app-theme');
      else root.setAttribute('data-app-theme', previous);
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
      const timezone = (value.timezone ?? null) === (confirmed.current?.timezone ?? null) ? undefined : value.timezone;
      const web_push_enabled = (value.web_push_enabled ?? true) === (confirmed.current?.web_push_enabled ?? true)
        ? undefined : value.web_push_enabled;
      const [result] = await Promise.allSettled([savePreferences(value, accountId, controller.signal, { timezone, web_push_enabled }), visual]);
      if (controller.signal.aborted) return;
      if (result.status === 'rejected') throw result.reason;

      confirm(result.value);
      return result.value;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
      else {
        if (error instanceof ApiHttpError && error.status === 409) onMismatch.current?.();
        throw error;
      }
    } finally {
      write.current = null;
      if (!controller.signal.aborted) setOptimisticTheme(undefined);
    }
  }

  async function persistTheme() {
    if (write.current || !queuedTheme.current?.ready) return;
    const controller = new AbortController();
    write.current = controller;
    setThemeSaving(true);
    try {
      while (queuedTheme.current?.ready && confirmed.current && !controller.signal.aborted) {
        const target: ThemeSelection = queuedTheme.current;
        try {
          if (confirmed.current.theme !== target.value) {
            const saved = await savePreferences({ ...confirmed.current, theme: target.value }, accountId, controller.signal);
            if (!controller.signal.aborted) confirm(saved);
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error instanceof ApiHttpError && error.status === 401) {
            queuedTheme.current = undefined;
            setOptimisticTheme(undefined);
            onExpired.current();
            return;
          }
          if (error instanceof ApiHttpError && error.status === 409) {
            queuedTheme.current = undefined;
            setOptimisticTheme(undefined);
            onMismatch.current?.();
            target.onFailure();
            return;
          }
          if (queuedTheme.current === target) target.onFailure();
        }
        // A newer click owns the paint; stale saves must not roll it back.
        if (!controller.signal.aborted && queuedTheme.current === target) {
          queuedTheme.current = undefined;
          setOptimisticTheme(undefined);
        }
      }
    } finally {
      write.current = null;
      if (!controller.signal.aborted) setThemeSaving(false);
    }
  }

  function selectTheme(value: Preferences['theme'], origin: ThemeOrigin, onFailure: () => void) {
    if (animating.current || !confirmed.current || (write.current && !queuedTheme.current)) return;
    animating.current = true;
    setThemeAnimating(true);
    const target = { value, onFailure, ready: false };
    queuedTheme.current = target;
    void revealTheme(() => {
      if (queuedTheme.current !== target) return;
      setOptimisticTheme(value);
      target.ready = true;
      queueMicrotask(() => void persistTheme());
    }, origin).finally(() => {
      animating.current = false;
      setThemeAnimating(false);
    });
  }

  return { preferences, theme, themeAnimating, themeSaving, selectTheme, loadError, save, retry: () => {
    setLoadError(undefined);
    setAttempt((value) => value + 1);
  } };
}

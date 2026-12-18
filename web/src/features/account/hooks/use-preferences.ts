import { parseLocale } from '@/locales';
import { toast } from 'sonner';
import { authCopy } from '@/locales/auth';
import { readAuthLocale } from '@/locales/auth-language';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError } from '@/lib/api/errors';
import { revealTheme, type ThemeOrigin } from '@/lib/theme-transition';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { authError } from '../../auth';
import { readPreferences, savePreferences, type PreferenceChanges, type Preferences } from '../api/preferences-api';

const preferencesChangedKey = 'portal.account.preferences.changed';

const fallbackCooldown = 60_000;

export function usePreferences(accountId: string, expireSession: () => void, initialPreferences?: Preferences, recheckSession?: () => void) {
  const onExpired = useRef(expireSession);
  const onMismatch = useRef(recheckSession);
  useLayoutEffect(() => { onExpired.current = expireSession; onMismatch.current = recheckSession; }, [expireSession, recheckSession]);
  const [attempt, setAttempt] = useState(0);
  const [initial] = useState(initialPreferences);
  const [preferences, setPreferences] = useState<Preferences | undefined>(initial);
  const [loadError, setLoadError] = useState<'checkFailed' | 'forbidden' | 'limited'>();
  const write = useRef<AbortController>(null);
  const confirmed = useRef(initial);
  const read = useRef<AbortController>(null);
  const pendingRefresh = useRef(false);
  const cooldownUntil = useRef(0);
  const [cooldown, setCooldown] = useState(0);
  const [themeAnimating, setThemeAnimating] = useState(false);
  const [themeSaving, setThemeSaving] = useState(false);

  function confirm(saved: Preferences) {
    confirmed.current = saved;
    setPreferences(saved);
  }

  function confirmWrite(saved: Preferences) {
    const before = confirmed.current;
    const changed = before?.theme !== saved.theme || before?.locale !== saved.locale
      || before?.timezone !== saved.timezone || before?.web_push_enabled !== saved.web_push_enabled;
    confirm(saved);
    if (!changed) return;
    // Send invalidation only. A sibling must prove its own account on the API read.
    try {
      window.localStorage.setItem(preferencesChangedKey, crypto.getRandomValues(new Uint32Array(4)).join('.'));
    } catch { /* Scoped reads still work when storage is unavailable. */ }
  }

  function beginWrite() {
    const controller = new AbortController();
    if (read.current) {
      read.current.abort();
      read.current = null;
      pendingRefresh.current = true;
    }
    write.current = controller;
    return controller;
  }

  function finishWrite(controller: AbortController) {
    write.current = null;
    if (!controller.signal.aborted && pendingRefresh.current) {
      pendingRefresh.current = false;
      setAttempt((value) => value + 1);
    }
  }

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== preferencesChangedKey || !event.newValue || event.storageArea !== window.localStorage) return;
      if (write.current) pendingRefresh.current = true;
      else setAttempt((value) => value + 1);
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (attempt === 0 && initial) return;
    const controller = new AbortController();
    read.current = controller;
    // Strict Mode's discarded initial setup never needs to reach the API.
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readPreferences(accountId, controller.signal).then((saved) => {
        if (!controller.signal.aborted) {
          if (write.current) pendingRefresh.current = true;
          else {
            confirm(saved);
            setLoadError(undefined);
          }
        }
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
        else {
          if (error instanceof ApiHttpError && error.status === 409) onMismatch.current?.();
          if (confirmed.current) return;
          const reason = authError(error, 'checkFailed');
          setLoadError(reason === 'forbidden' || reason === 'limited' ? reason : 'checkFailed');
        }
      }).finally(() => { if (read.current === controller) read.current = null; });
    });
    return () => {
      controller.abort();
      if (read.current === controller) read.current = null;
    };
  }, [accountId, attempt, initial]);

  useLayoutEffect(() => () => {
    write.current?.abort();
  }, []);

  const theme = preferences?.theme;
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

  useEffect(() => {
    if (!cooldown) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const remaining = cooldown - Date.now();
      if (remaining <= 0) {
        cooldownUntil.current = 0;
        setCooldown(0);
      } else timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    }
    refresh();
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function save(value: PreferenceChanges, origin?: ThemeOrigin) {
    if (write.current || cooldownUntil.current > Date.now() || Object.keys(value).length === 0) return;
    const controller = beginWrite();
    setThemeSaving(true);
    try {
      const saved = await savePreferences(value, accountId, controller.signal);
      if (controller.signal.aborted) return;

      const system = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      const resolved = (selected: Preferences['theme'] | undefined) => selected === 'system' ? system : selected;
      if (origin && value.theme !== undefined && resolved(confirmed.current?.theme) !== resolved(saved.theme)) {
        setThemeAnimating(true);
        const apply = () => { if (!controller.signal.aborted) confirmWrite(saved); };
        await revealTheme(apply, origin).catch(apply);
      } else confirmWrite(saved);
      if (!controller.signal.aborted) return saved;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) onExpired.current();
      else if (error instanceof ApiHttpError && error.status === 429) {
        const now = Date.now();
        const deadline = retryAfterTime(error);
        cooldownUntil.current = Number.isFinite(deadline) && deadline > now ? deadline : now + fallbackCooldown;
        setCooldown(cooldownUntil.current);
        const queryLocale = parseLocale(new URLSearchParams(location.search).get('lang'));
        const locale = queryLocale ?? confirmed.current?.locale ?? readAuthLocale(undefined);
        toast.error(authCopy[locale].limited, { id: 'preferences-rate-limit' });
      } else {
        if (error instanceof ApiHttpError && error.status === 409) onMismatch.current?.();
        throw error;
      }
    } finally {
      finishWrite(controller);
      if (!controller.signal.aborted) {
        setThemeSaving(false);
        setThemeAnimating(false);
      }
    }
  }

  function selectTheme(value: Preferences['theme'], origin: ThemeOrigin, onFailure: () => void) {
    if (!confirmed.current || confirmed.current.theme === value) return;
    void save({ theme: value }, origin).catch(onFailure);
  }

  return { preferences, theme, themeAnimating, themeSaving, coolingDown: cooldown !== 0, selectTheme, loadError, save, retry: () => {
    setLoadError(undefined);
    setAttempt((value) => value + 1);
  } };
}

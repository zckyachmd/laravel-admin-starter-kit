import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IdentityError } from '../auth/auth-api';
import { authError } from '../auth/auth-copy';
import { readPreferences, savePreferences, type Preferences } from './preferences-api';

export function usePreferences(expireSession: () => void) {
  const onExpired = useRef(expireSession);
  useLayoutEffect(() => { onExpired.current = expireSession; }, [expireSession]);
  const [attempt, setAttempt] = useState(0);
  const [preferences, setPreferences] = useState<Preferences>();
  const [loadError, setLoadError] = useState<'checkFailed' | 'forbidden' | 'limited'>();
  const write = useRef<AbortController>(null);

  useEffect(() => {
    const controller = new AbortController();
    readPreferences(controller.signal).then((saved) => {
      if (!controller.signal.aborted) setPreferences(saved);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof IdentityError && error.status === 401) onExpired.current();
      else {
        const reason = authError(error, 'checkFailed');
        setLoadError(reason === 'forbidden' || reason === 'limited' ? reason : 'checkFailed');
      }
    });
    return () => controller.abort();
  }, [attempt]);

  useLayoutEffect(() => () => write.current?.abort(), []);

  const theme = preferences?.theme;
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

  async function save(value: Preferences) {
    const controller = new AbortController();
    write.current = controller;
    try {
      const saved = await savePreferences(value, controller.signal);
      if (controller.signal.aborted) return;
      setPreferences(saved);
      return saved;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof IdentityError && error.status === 401) onExpired.current();
      else throw error;
    } finally {
      write.current = null;
    }
  }

  return { preferences, loadError, save, retry: () => {
    setLoadError(undefined);
    setAttempt((value) => value + 1);
  } };
}

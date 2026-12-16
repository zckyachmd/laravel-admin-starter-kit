import { toast } from 'sonner';
import { authCopy } from '@/locales/auth';
import { readAuthLocale } from '@/locales/auth-language';
import type { Locale } from '@/locales';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError } from '@/lib/api/errors';

export function showAuthRateLimit(locale: Locale) {
  toast.error(authCopy[locale].limited, { id: 'auth-rate-limit' });
}

export function useAuthCooldown(locale?: Locale) {
  const active = useRef(false);
  const deadline = useRef(0);
  const pending = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [until, setUntil] = useState(0);
  useEffect(() => {
    if (!until) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const remaining = until - Date.now();
      if (remaining <= 0) setUntil((current) => current === until ? 0 : current);
      else timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(refresh, Math.max(0, Math.min(until - Date.now(), 2_147_483_647)));
    return () => clearTimeout(timer);
  }, [until]);
  const observe = useCallback((error: unknown) => {
    if (!(error instanceof ApiHttpError) || error.status !== 429) return false;
    if (!active.current) return true;
    const next = retryAfterTime(error);
    if (Number.isFinite(next) && next > Date.now()) {
      deadline.current = Math.max(deadline.current, next);
      setUntil(deadline.current);
    }
    showAuthRateLimit(locale ?? readAuthLocale(new URLSearchParams(location.search).get('lang')));
    return true;
  }, [locale]);
  function isBlocked() {
    return !active.current || pending.current || Date.now() < deadline.current;
  }
  return {
    coolingDown: until !== 0,
    isBlocked,
    isActive: () => active.current,
    begin: () => {
      if (isBlocked()) return false;
      pending.current = true;
      return true;
    },
    finish: () => { pending.current = false; },
    observe,
  };
}

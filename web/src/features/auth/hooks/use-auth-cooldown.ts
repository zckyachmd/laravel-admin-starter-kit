import { useEffect, useState } from 'react';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { ApiHttpError } from '@/lib/api/errors';

export function useAuthCooldown() {
  const [until, setUntil] = useState(0);
  useEffect(() => {
    if (!until) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const remaining = until - Date.now();
      if (remaining <= 0) setUntil(0);
      else timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(refresh, Math.max(0, Math.min(until - Date.now(), 2_147_483_647)));
    return () => clearTimeout(timer);
  }, [until]);
  return {
    coolingDown: until !== 0,
    observe: (error: unknown) => {
      if (!(error instanceof ApiHttpError) || error.status !== 429) return false;
      const deadline = retryAfterTime(error);
      if (Number.isFinite(deadline) && deadline > Date.now()) {
        setUntil((value) => Math.max(value, deadline));
      }
      return true;
    },
  };
}

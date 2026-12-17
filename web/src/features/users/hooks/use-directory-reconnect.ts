import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { connectionRestoredEvent } from '@/lib/connectivity-events';

export function useDirectoryReconnect(client: QueryClient, key: QueryKey, presenceEnabled: boolean) {
  const reconnect = useEffectEvent(() => {
    if (presenceEnabled || navigator.onLine === false) return;

    // Read the exact cache state, not a placeholder or another filter's prior rows.
    const state = client.getQueryState(key);
    if (state?.status !== 'success' || state.fetchStatus !== 'idle') return;

    void client.refetchQueries({ queryKey: key, exact: true, type: 'active' }, { cancelRefetch: false });
  });

  useEffect(() => {
    // The app emits this once after its recovery check, not on every browser online event.
    window.addEventListener(connectionRestoredEvent, reconnect);
    return () => window.removeEventListener(connectionRestoredEvent, reconnect);
  }, []);
}

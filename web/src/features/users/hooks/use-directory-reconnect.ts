import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { ApiHttpError } from '@/lib/api/errors';

export function reconcileDirectory(client: QueryClient, key: QueryKey) {
  // Read the exact cache state, not a placeholder or another filter's prior rows.
  const state = client.getQueryState(key);
  if (!state) return false;
  if (state.status === 'pending') return state.fetchStatus === 'fetching';
  const { error } = state;
  const recoverable = error instanceof TypeError
    || (error instanceof ApiHttpError && [502, 503, 504].includes(error.status));
  if (state.status !== 'success' && !recoverable) return false;
  if (state.fetchStatus === 'idle') {
    void client.refetchQueries({ queryKey: key, exact: true, type: 'active' }, { cancelRefetch: false });
  }
  return true;
}

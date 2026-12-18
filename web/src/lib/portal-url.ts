export type PortalState = {
  notice?: 'expired' | 'passwordChanged' | 'authenticatorEnabled';
  focusDirectoryUser?: string;
};

// Keep the public query-string contract rather than coercing values into JSON.
// Existing URLSearchParams consumers retain duplicates, encoding, and unknown keys.
export function parsePortalSearch(search: string) {
  return search ? { portalQuery: search.startsWith('?') ? search : '?' + search } : {};
}
// Leaf routes can type their navigation options without changing the public URL codec.
export function validatePortalQuery(search: Record<string, unknown>): { portalQuery?: string } {
  return typeof search.portalQuery === 'string' ? { portalQuery: search.portalQuery } : {};
}

export function stringifyPortalSearch(search: Record<string, unknown>) {
  return typeof search.portalQuery === 'string' ? search.portalQuery : '';
}

// Browser Back can revisit entries made before the router upgrade. Keep only
// the existing portal state while supplying TanStack's numeric history index.
export function portalHistoryState(state: unknown) {
  const entry = (typeof state === 'object' && state !== null ? state : null) as { key?: string; __TSR_key?: string; __TSR_index?: number; idx?: number;
    portal?: PortalState | null; usr?: PortalState | null } | null;
  const index = entry?.__TSR_index ?? entry?.idx;
  return {
    ...entry,
    __TSR_index: typeof index === 'number' && Number.isSafeInteger(index) ? index : 0,
    portal: entry?.portal ?? entry?.usr ?? null,
  };
}

import { createContext, useContext } from 'react';

export const DisplayTimeZone = createContext<string | undefined>(undefined);

export function resolveDisplayTimeZone(preference?: string | null) {
  if (!preference) return undefined;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: preference }).resolvedOptions().timeZone;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return undefined;
  }
}

export function useDisplayTimeZone() {
  return useContext(DisplayTimeZone);
}

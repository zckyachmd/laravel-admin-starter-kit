import { createContext, useContext } from 'react';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { parseDisplayTimeZone } from '@/lib/time-zone';

export const DisplayTimeZone = createContext<string | undefined>(undefined);

export function applicationDisplayTimeZone() {
  return authCapabilities().display_timezone;
}

export function resolveDisplayTimeZone(preference?: string | null) {
  return parseDisplayTimeZone(preference) ?? applicationDisplayTimeZone();
}

export function useDisplayTimeZone() {
  return useContext(DisplayTimeZone) ?? applicationDisplayTimeZone();
}

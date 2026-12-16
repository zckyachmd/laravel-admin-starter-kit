import { ApiHttpError } from './errors';

export const connectionRetryDelays = [1000, 2500] as const;

export function canRetryConnection(error: unknown): boolean {
  return !(error instanceof ApiHttpError) || error.status === 429 || error.status >= 500;
}

export function retryAfterTime(error: unknown): number {
  if (!(error instanceof ApiHttpError) || !error.retryAfter) return 0;
  return /^\d+$/.test(error.retryAfter)
    ? Date.now() + Number(error.retryAfter) * 1000
    : Date.parse(error.retryAfter) || 0;
}

export function connectionRetryDelay(delay: number, notBefore: number): number {
  return Math.min(2_147_483_647, Math.max(delay, notBefore - Date.now()));
}

import { useEffect } from 'react';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/generated/v1';

type Visit = paths['/api/v1/activity/visits']['post']['requestBody']['content']['application/json'];
export type ActivityModule = Visit['module'];

// In-memory only. A failed or rejected send isn't queued or retried in the background.
const recent = new Map<string, number>();
const interval = 5 * 60 * 1000;

export function trackModuleVisit(actor: number, module: ActivityModule, ready: boolean) {
  if (!ready || !navigator.onLine) return;

  const key = `${actor}:${module}`;
  const now = Date.now();
  for (const [entry, expiresAt] of recent) if (expiresAt <= now) recent.delete(entry);
  if (recent.has(key)) return;

  const cookie = document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('XSRF-TOKEN='));
  if (!cookie) return;
  let xsrf: string;
  try {
    xsrf = decodeURIComponent(cookie.slice('XSRF-TOKEN='.length));
  } catch {
    return;
  }
  if (!xsrf) return;

  recent.set(key, now + interval);
  void api.POST('/api/v1/activity/visits', {
    body: { module },
    params: { header: { 'X-XSRF-TOKEN': xsrf } },
    redirect: 'error',
    keepalive: true,
  }).catch(() => {
    // Best-effort; do not refresh authentication or change page state.
  });
}

export function ModuleVisit({ actor, module, ready }: { actor: number; module: ActivityModule; ready: boolean }) {
  useEffect(() => trackModuleVisit(actor, module, ready), [actor, module, ready]);
  return null;
}

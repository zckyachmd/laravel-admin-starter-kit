import { useEffect } from 'react';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/generated/v1';

type Visit = paths['/api/v1/activity/visits']['post']['requestBody']['content']['application/json'];
export type ActivityModule = Visit['module'];
type TeamVisit = paths['/api/v1/teams/{team}/activity/visits']['post']['requestBody']['content']['application/json'];
export type ActivityVisit = { module: ActivityModule; scope: 'instance' }
  | { module: TeamVisit['module']; scope: 'active-team' };

// In-memory only. A failed or rejected send isn't queued or retried in the background.
const recent = new Map<string, number>();
const interval = 5 * 60 * 1000;

export function trackModuleVisit(actor: string, visit: ActivityVisit, ready: boolean, teamId?: string) {
  if (!ready || !navigator.onLine) return;

  const { module } = visit;
  const scopedTeam = visit.scope === 'active-team' ? teamId : undefined;
  const key = `${actor}:${scopedTeam ?? 'instance'}:${module}`;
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
  const request = visit.scope === 'instance' || scopedTeam === undefined
    ? api.POST('/api/v1/activity/visits', {
      body: { module }, params: { header: { 'X-XSRF-TOKEN': xsrf } }, redirect: 'error', keepalive: true,
    })
    : api.POST('/api/v1/teams/{team}/activity/visits', {
      body: { module: visit.module }, params: { path: { team: scopedTeam }, header: { 'X-XSRF-TOKEN': xsrf } }, redirect: 'error', keepalive: true,
    });
  void request.catch(() => {
    // Best-effort; do not refresh authentication or change page state.
  });
}

export function ModuleVisit({ actor, visit, ready, teamId }: { actor: string; visit: ActivityVisit; ready: boolean; teamId?: string }) {
  useEffect(() => trackModuleVisit(actor, visit, ready, teamId), [actor, visit, ready, teamId]);
  return null;
}

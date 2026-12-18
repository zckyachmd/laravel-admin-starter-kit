import { api } from '@/lib/api/client';

export function listAuditTrail(signal: AbortSignal, teamId?: string, cursor?: string) {
  const query = { cursor };
  return teamId === undefined
    ? api.GET('/api/v1/audit-trail', { signal, params: { query } })
    : api.GET('/api/v1/teams/{team}/audit-trail', { signal, params: { path: { team: teamId }, query } });
}

type AuditResponse = NonNullable<Awaited<ReturnType<typeof listAuditTrail>>['data']>;
export type AuditPage = { data: AuditResponse['data']; has_more: boolean; next_cursor?: string };

export function auditContinuation(payload: AuditPage, previous?: string) {
  if (!payload.has_more) return undefined;
  if (!payload.next_cursor || payload.next_cursor === previous) throw new Error('Invalid audit continuation');
  return payload.next_cursor;
}

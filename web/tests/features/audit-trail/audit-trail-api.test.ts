import { fixtureId } from '../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { auditContinuation, listAuditTrail } from '@/features/audit-trail/audit-trail-api';
import { api } from '@/lib/api/client';

afterEach(() => vi.restoreAllMocks());

test('sends cursors only to the selected instance or team endpoint', async () => {
  const get = vi.spyOn(api, 'GET').mockRejectedValue(new Error('offline'));
  const signal = new AbortController().signal;
  await expect(listAuditTrail(signal, undefined, 'instance-token')).rejects.toThrow('offline');
  await expect(listAuditTrail(signal, fixtureId(9), 'team-token')).rejects.toThrow('offline');
  expect(get).toHaveBeenNthCalledWith(1, '/api/v1/audit-trail', { signal, params: { query: { cursor: 'instance-token' } } });
  expect(get).toHaveBeenNthCalledWith(2, '/api/v1/teams/{team}/audit-trail', {
    signal, params: { path: { team: fixtureId(9) }, query: { cursor: 'team-token' } },
  });
});

test('continues through empty pages but never loops on a missing or repeated cursor', () => {
  expect(auditContinuation({ data: [], has_more: true, next_cursor: 'next' }, 'prior')).toBe('next');
  expect(auditContinuation({ data: [], has_more: false }, 'next')).toBeUndefined();
  expect(() => auditContinuation({ data: [], has_more: true })).toThrow();
  expect(() => auditContinuation({ data: [], has_more: true, next_cursor: 'next' }, 'next')).toThrow();
});

test('supports the real redacted field vocabulary without echoing unknown keys', async () => {
  const { auditFieldLabel, auditEventLabel } = await import('@/locales/audit-trail');
  expect(auditFieldLabel('permission_count', 'id')).toBe('Jumlah izin');
  expect(auditFieldLabel('not-a-public-field', 'en')).toBeUndefined();
  expect(auditEventLabel('team_member_removed', 'en')).toBe('Team member removed');
  expect(auditEventLabel('__proto__', 'en')).toBeUndefined();
});

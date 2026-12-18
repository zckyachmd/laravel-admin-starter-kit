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

test('projects only reviewed team audit facts and exact changes without exposing optional private data', async () => {
  const { teamAuditEvent } = await import('@/features/audit-trail/team-audit-event');
  const event = {
    event: 'team_member_removed', field: 'member', before: true, after: false,
    actor_id: fixtureId(1), subject_user_id: fixtureId(2), occurred_at: '2026-12-18T05:00:00Z',
    reason: 'Uncontracted private data', raw_metadata: 'Do not display this',
  } as const;
  const detail = teamAuditEvent(event, 'id', 'Tim Uji');
  expect(detail).toEqual({
    title: 'Anggota tim dikeluarkan', facts: [
      { label: 'Modul', value: 'Tim' }, { label: 'Tim terkait', value: 'Tim Uji' },
      { label: 'ID pelaku', value: fixtureId(1) }, { label: 'ID akun', value: fixtureId(2) },
    ], changes: [{ label: 'Keanggotaan tim', before: 'Ya', after: 'Tidak' }], outcomes: [],
  });
  expect(teamAuditEvent({ event: 'team_invitation_declined', actor_id: null, subject_user_id: null, occurred_at: event.occurred_at }, 'en').facts)
    .toEqual([{ label: 'Module', value: 'Teams' }]);
});

test('distinguishes an absent previous permission count from zero', async () => {
  const { teamAuditEvent } = await import('@/features/audit-trail/team-audit-event');
  const event = {
    event: 'team_role_created', field: 'permission_count', before: null, after: 0,
    name_changed: false, permissions_changed: false, role_id: 1, actor_id: fixtureId(1), occurred_at: '2026-12-18T05:00:00Z',
  } as const;
  expect(teamAuditEvent(event, 'en').changes).toEqual([{ label: 'Permission count', before: 'No previous value', after: '0' }]);
});

import { expect, test } from 'vitest';
import { parseInvitation, validInvitationId } from '@/features/invitations/api/in-app-invitations';
import { fixtureId } from '../../support/fixture-id';

test('only projects the validated private invitation read model', () => {
  const item = { id: fixtureId(12), team_name: 'Fixture team', expires_at: '2030-01-01T12:00:00Z', status: 'pending' };
  expect(parseInvitation({ ...item, token: 'not-for-client', url: 'not-a-destination' })).toEqual({ ...item, inviter_name: undefined });
  expect(parseInvitation({ ...item, status: 'revoked' }).status).toBe('revoked');
  expect(() => parseInvitation({ ...item, status: 'unknown' })).toThrow();
  expect(() => parseInvitation({ ...item, expires_at: 'not-a-date' })).toThrow();
  expect(validInvitationId('1')).toBe(false);
});

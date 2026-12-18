import { expect, test } from 'vitest';
import { isPublicEntityId } from '@/lib/public-entity-id';
import { usersQuery } from '@/features/users/api/users-api';
import { fixtureId } from '../support/fixture-id';

test('accepts only canonical lowercase UUIDv7 for public identities and the team filter', () => {
  const id = fixtureId(42);
  expect(isPublicEntityId(id)).toBe(true);
  expect(usersQuery(new URLSearchParams({ team_id: id })).team_id).toBe(id);
  for (const invalid of [null, 42, '42', id.toUpperCase(), id.replace('-7000-', '-4000-'), id.replace('-8000-', '-0000-'), id + '/']) {
    expect(isPublicEntityId(invalid)).toBe(false);
    expect(usersQuery(new URLSearchParams({ team_id: String(invalid) })).team_id).toBeUndefined();
  }
});

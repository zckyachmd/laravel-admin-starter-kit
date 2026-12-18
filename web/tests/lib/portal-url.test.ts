import { fixtureId } from '../support/fixture-id';
import { describe, expect, it } from 'vitest';
import { parsePortalSearch, portalHistoryState, stringifyPortalSearch } from '@/lib/portal-url';

describe('portal navigation URL contract', () => {
  it('round-trips raw search, duplicate keys, and nested drawer return targets', () => {
    const query = '?q=Foo%20%26%20Bar&team_id=1&from=q%3Dvalue%2520x%26lang%3Did&team_id=7&lang=id&next=0&__proto__=x';
    expect(stringifyPortalSearch(parsePortalSearch(query))).toBe(query);
    expect(new URLSearchParams(query).getAll('team_id')).toEqual(['1', '7']);
    expect(new URLSearchParams(query).get('from')).toBe('q=value%20x&lang=id');
    expect(stringifyPortalSearch(parsePortalSearch(''))).toBe('');
  });

  it('keeps notices and row focus across browser Back entries created before the migration', () => {
    expect(portalHistoryState({ idx: 5, key: 'old', usr: { notice: 'expired' } }))
      .toMatchObject({ __TSR_index: 5, key: 'old', portal: { notice: 'expired' } });
    expect(portalHistoryState({ __TSR_index: 8, __TSR_key: 'new', portal: { focusDirectoryUser: fixtureId(42) } }))
      .toMatchObject({ __TSR_index: 8, __TSR_key: 'new', portal: { focusDirectoryUser: fixtureId(42) } });
    expect(portalHistoryState(null)).toEqual({ __TSR_index: 0, portal: null });
  });
});

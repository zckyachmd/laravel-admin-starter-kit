import { fixtureId } from '../../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { createDirectoryPresenceStore } from '@/features/users/lib/directory-presence-store';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('a snapshot notifies only changed indicators, then expires known states to unknown', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  const time = new Date('2026-12-17T00:00:00Z');
  vi.setSystemTime(time);
  const store = createDirectoryPresenceStore();
  const first = vi.fn();
  const second = vi.fn();
  store.subscribe(fixtureId(1), first);
  store.subscribe(fixtureId(2), second);
  const last_seen_at = time.toISOString();
  const expires_at = new Date(+time + 90_000).toISOString();
  store.seed({ id: fixtureId(1), presence: { state: 'idle', expires_at }, last_seen_at });
  store.seed({ id: fixtureId(2), presence: { state: 'offline', expires_at }, last_seen_at });
  first.mockClear(); second.mockClear();

  const next = { id: fixtureId(1), presence: { state: 'online' as const, expires_at }, last_seen_at };
  store.apply([fixtureId(1)], [next]);
  store.apply([fixtureId(1)], [next]);
  expect(first).toHaveBeenCalledOnce();
  expect(second).not.toHaveBeenCalled();
  expect(store.read(fixtureId(1))?.state).toBe('online');

  vi.advanceTimersByTime(90_000);
  expect(store.read(fixtureId(1))).toEqual({ state: 'unknown', lastSeenAt: last_seen_at });
  expect(store.read(fixtureId(2))?.state).toBe('unknown');
});

test('the compact snapshot uses distinct visible IDs, capped at 50', () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('IntersectionObserver', undefined);
  const store = createDirectoryPresenceStore();
  expect(store.observe('2', { closest: () => null } as unknown as Element)).toBeUndefined();
  expect(store.observe(fixtureId(42).toUpperCase(), { closest: () => null } as unknown as Element)).toBeUndefined();
  const stop = store.observe(fixtureId(1), { closest: () => null } as unknown as Element);
  store.observe(fixtureId(1), { closest: () => null } as unknown as Element);
  for (let id = 2; id <= 60; id++) store.observe(fixtureId(id), { closest: () => null } as unknown as Element);
  expect(store.visible()).toEqual(Array.from({ length: 50 }, (_, index) => fixtureId(index + 1)));
  stop?.();
  expect(store.visible()).toContain(fixtureId(1));
});

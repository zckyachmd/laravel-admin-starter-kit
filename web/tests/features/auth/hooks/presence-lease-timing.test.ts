import { afterEach, expect, test, vi } from 'vitest';
import { nextPresenceSend } from '@/features/auth/hooks/use-presence-lease';

afterEach(() => vi.useRealTimers());

test('normal activity retains the 30-second lease and separates precisely timed state transitions', () => {
  vi.useFakeTimers();
  vi.setSystemTime(42_000);
  expect(nextPresenceSend(Date.now(), 21_000, 30_000, true)).toBe(60_000);
  vi.setSystemTime(139_000);
  expect(nextPresenceSend(Date.now(), 21_000, 120_000, true)).toBe(141_000);
  vi.setSystemTime(141_000);
  expect(nextPresenceSend(Date.now(), 21_000, 120_000, true)).toBe(141_000);
  vi.setSystemTime(143_000);
  expect(nextPresenceSend(Date.now(), 143_000, 141_000, false)).toBe(143_000);
  vi.setSystemTime(144_000);
  expect(nextPresenceSend(Date.now(), 144_000, 143_000, true)).toBe(173_000);
});

test('focus recovery can be earlier but retains a minimum interval', () => {
  expect(nextPresenceSend(81_000, 81_000, 80_000, true, true)).toBe(85_000);
  expect(nextPresenceSend(81_000, 0, 80_000, true, false)).toBe(110_000);
});

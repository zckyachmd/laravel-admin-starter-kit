import { expect, test } from 'vitest';
import { resolveDisplayTimeZone } from '@/lib/display-time-zone';
import { accessRequestDate } from '@/locales/access-requests';
import { dashboardClock } from '@/features/dashboard/lib/dashboard-clock';

test('an explicit zone affects dashboard and event dates without modifying their UTC instants', () => {
  const stamp = '2026-12-16T02:00:00Z';
  const timeZone = resolveDisplayTimeZone('Asia/Jakarta');
  expect(timeZone).toBe('Asia/Jakarta');
  expect(dashboardClock('id', timeZone)(new Date(stamp), 'Nadia').time).toBe('09.00');
  expect(accessRequestDate('id', stamp, timeZone)).toContain('09.00');
  expect(accessRequestDate('id', stamp, 'UTC')).toContain('02.00');
  expect(new Date(stamp).toISOString()).toBe('2026-12-16T02:00:00.000Z');
});

test('follow-device and stale unknown zone both use the device default', () => {
  expect(resolveDisplayTimeZone(null)).toBeUndefined();
  expect(resolveDisplayTimeZone('Unknown/Zone')).toBeUndefined();
});

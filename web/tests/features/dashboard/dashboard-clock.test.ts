import { expect, test } from 'vitest';
import { dashboardClock, minuteDelay } from '@/features/dashboard/lib/dashboard-clock';

test('uses the selected zone to update greeting, date, and daily note at local midnight', () => {
  const jakarta = dashboardClock('id', 'Asia/Jakarta');
  const before = jakarta(new Date('2026-12-15T16:59:00Z'), '  Nadia Putri  ');
  const after = jakarta(new Date('2026-12-15T17:00:00Z'), 'Nadia Putri');
  expect(before).toMatchObject({
    greeting: 'Selamat malam, Nadia.', dateKey: '2026-12-15', time: '23.59',
    zone: 'WIB', note: 'Ruang untuk berpikir jernih dan bekerja bersama.',
  });
  expect(after).toMatchObject({
    greeting: 'Selamat malam, Nadia.', dateKey: '2026-12-16', time: '00.00',
    note: 'Pekerjaan yang rapi membantu orang berikutnya.',
  });
  expect(jakarta(new Date('2026-12-16T10:14:00Z'), 'Nadia Putri').note).toBe(after.note);
  const london = dashboardClock('en', 'Europe/London');
  expect(london(new Date('2026-12-15T17:00:00Z'), 'Nadia Putri')).toMatchObject({
    dateKey: '2026-12-15', time: '17:00', note: 'Space to think clearly and work together.',
  });
});

test('falls back to the device zone for an invalid or absent preference', () => {
  const timestamp = new Date('2026-12-10T10:20:44Z');
  expect(dashboardClock('en', 'Invalid/Zone')(timestamp, ''))
    .toEqual(dashboardClock('en')(timestamp, ''));
});

test('schedules on minute boundaries rather than an interval from mount', () => {
  expect(minuteDelay(Date.parse('2026-12-15T23:59:59.900Z'))).toBe(100);
  expect(minuteDelay(Date.parse('2026-12-16T00:00:00Z'))).toBe(60_000);
});

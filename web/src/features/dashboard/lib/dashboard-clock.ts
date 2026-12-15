import type { Locale } from '@/locales';

const dailyNotes = [
  ['Ruang untuk berpikir jernih dan bekerja bersama.', 'Space to think clearly and work together.'],
  ['Pekerjaan yang rapi membantu orang berikutnya.', 'Careful work helps the next person.'],
  ['Pertanyaan yang tepat membuat langkah berikutnya lebih jelas.', 'A good question makes the next step clearer.'],
  ['Hal yang rumit lebih mudah dipahami saat dijelaskan bersama.', 'Complex ideas get clearer when we explain them together.'],
  ['Ide yang baik layak diberi ruang untuk diuji.', 'Good ideas deserve room to be tested.'],
  ['Kejelasan hari ini memudahkan keputusan esok.', 'Clarity today helps with tomorrow’s decisions.'],
  ['Kerja yang baik memberi ruang untuk saling memahami.', 'Good work leaves room to understand each other.'],
] as const;
const noteEpoch = Date.parse('2026-12-15T00:00:00Z');
const dayMs = 86_400_000;

export const minuteDelay = (now: number) => 60_000 - (now % 60_000);

export function dashboardClock(locale: Locale, preferredTimeZone?: string) {
  let timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (preferredTimeZone) {
    try {
      timeZone = new Intl.DateTimeFormat('en', { timeZone: preferredTimeZone }).resolvedOptions().timeZone;
    } catch { /* Ignore an unavailable or invalid preference. */ }
  }
  const language = locale === 'id' ? 'id-ID' : 'en-GB';
  const clock = new Intl.DateTimeFormat(language, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
  const date = new Intl.DateTimeFormat(language, { timeZone, weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const calendar = new Intl.DateTimeFormat('en', { timeZone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' });
  const get = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';

  return (now: Date, name: string) => {
    const timeParts = clock.formatToParts(now);
    const hours = get(timeParts, 'hour');
    const minutes = get(timeParts, 'minute');
    const hour = Number(hours);
    const dateParts = calendar.formatToParts(now);
    const dateKey = [get(dateParts, 'year').padStart(4, '0'), get(dateParts, 'month'), get(dateParts, 'day')].join('-');
    const day = (Date.parse(`${dateKey}T00:00:00Z`) - noteEpoch) / dayMs;
    const index = ((day % dailyNotes.length) + dailyNotes.length) % dailyNotes.length;
    const firstName = name.trim().split(/\s+/u)[0] ?? '';
    const salutation = locale === 'id'
      ? hour < 5 || hour >= 18 ? 'Selamat malam' : hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : 'Selamat sore'
      : hour < 5 || hour >= 18 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon';

    return {
      greeting: `${salutation}${firstName ? `, ${firstName}` : ''}.`,
      note: dailyNotes[index]?.[locale === 'id' ? 0 : 1] ?? '',
      time: `${hours}${locale === 'id' ? '.' : ':'}${minutes}`,
      date: date.format(now),
      dateKey,
      zone: get(timeParts, 'timeZoneName'),
    };
  };
}

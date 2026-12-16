import * as en from './en/access-requests';
import * as id from './id/access-requests';

export const accessRequestCopy = { en: en.accessRequestCopy, id: id.accessRequestCopy } as const;

export function accessRequestDate(locale: 'en' | 'id', timestamp: string, timeZone?: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(timestamp));
}

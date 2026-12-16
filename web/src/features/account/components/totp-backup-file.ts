import type { Locale } from '@/locales';
import { totpCopy } from './totp-copy';

export type BackupCodeAccount = { name: string; email: string };

export function createBackupCodeFile({ account, codes, issuedAt, locale, timeZone }: {
  account: BackupCodeAccount;
  codes: string[];
  issuedAt: Date;
  locale: Locale;
  timeZone?: string;
}) {
  const copy = totpCopy[locale];
  const timestamp = issuedAt.toISOString();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long', timeZone }).format(issuedAt);
  const accountLabel = [account.name.replace(/[\r\n]+/g, ' ').trim(), account.email].filter(Boolean).join(' · ');
  return {
    filename: `backup-codes-${timestamp.slice(0, 10)}.txt`,
    content: [copy.backup, `${copy.account}: ${accountLabel}`, `${copy.issuedAt}: ${date}`, '', ...codes, ''].join('\n'),
  };
}

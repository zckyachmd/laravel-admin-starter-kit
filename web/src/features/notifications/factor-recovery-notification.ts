import type { Locale } from '@/locales';
import type { NotificationPage } from './notifications-api';

export function factorRecoveryNotification(item: NotificationPage['data'][number] | undefined, locale: Locale) {
  if (item?.type === 'user_sign_in_factor_recovery_requested') {
    return locale === 'id' ? 'Persetujuan pemulihan akses diminta' : 'Sign-in recovery approval requested';
  }
  if (item?.type === 'user_sign_in_factor_recovery_completed') {
    return locale === 'id' ? 'Pemulihan akses masuk selesai' : 'Sign-in recovery completed';
  }
}

export function recoveryNotificationHasAction(item: NotificationPage['data'][number] | undefined) {
  return item?.type === 'user_sign_in_factor_recovery_requested';
}

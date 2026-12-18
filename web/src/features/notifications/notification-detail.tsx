import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { notificationsCopy } from '@/locales/notifications';
import { isPublicEntityId } from '@/lib/public-entity-id';
import { teamInvitationCopy } from '@/locales/team-invitations';
import type { NotificationPage } from './notifications-api';
import { factorRecoveryNotification } from './factor-recovery-notification';

export type InboxNotification = NotificationPage['data'][number];

export function invitedTeamNotice(item: InboxNotification | undefined) {
  return item?.type === 'team_invitation_received' && isPublicEntityId(item?.id);
}

export function informationalNotificationTitle(item: InboxNotification, locale: Locale) {
  return invitedTeamNotice(item) ? teamInvitationCopy[locale].inboxTitle
    : factorRecoveryNotification(item, locale) ?? notificationsCopy[locale].informationTitle;
}

export function NotificationDetail({ item, locale, close, restoreFocus }: {
  item: InboxNotification; locale: Locale; close: () => void; restoreFocus: () => void;
}) {
  const copy = notificationsCopy[locale];
  const timeZone = useDisplayTimeZone();
  const observed = new Date(item.created_at);
  return <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
    <DialogContent className="notification-info-dialog" onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader title={informationalNotificationTitle(item, locale)} closeLabel={copy.closeDetails} />
      <div className="notification-info-body">
        <DialogDescription>{item.type === 'user_sign_in_factor_recovery_completed'
          ? copy.recoveryCompletedDetails : copy.informationDescription}</DialogDescription>
        {Number.isFinite(observed.getTime()) && <time className="ui-muted" dateTime={item.created_at}>
          {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(observed)}
        </time>}
        <footer><DialogClose asChild><Button variant="secondary">{copy.close}</Button></DialogClose></footer>
      </div>
    </DialogContent>
  </Dialog>;
}

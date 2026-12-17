import { createFileRoute } from '@tanstack/react-router';
import { TeamInvitationEntry } from '@/app/portal-route-entries';
import { teamInvitationCopy } from '@/locales/team-invitations';

export const Route = createFileRoute('/accept-team-invitation')({
  component: TeamInvitationEntry,
  staticData: { portal: { title: (locale) => teamInvitationCopy[locale].title } },
});

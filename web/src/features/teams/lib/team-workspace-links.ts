import { workspacePaths } from '@/app/portal-paths';

export type TeamDestination = 'members' | 'invitations' | 'access-requests' | 'activity' | 'audit-trail';

export function teamWorkspaceHref(teamId: string, destination: TeamDestination, language: string | null) {
  const path = workspacePaths.teams + '/' + encodeURIComponent(teamId) + (destination === 'members' ? '' : '/' + destination);
  return language ? path + '?' + new URLSearchParams({ lang: language }).toString() : path;
}

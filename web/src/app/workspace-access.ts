import type { ActivityModule } from '@/features/activity/module-visit';
import type { Identity } from '@/features/auth';

export type WorkspaceModule = ActivityModule | 'activity' | 'auditTrail' | 'roles' | 'teams' | 'accessRequests';
export type WorkspaceNavigationIdentity = Pick<Identity, 'navigation' | 'active_team_id' | 'active_team_read_only' | 'teams' | 'can_use_instance'>;

// Layout visibility, not API authorization. Use the same decision at the outlet
// and in navigation so hidden modules cannot also appear as usable deep links.
export function workspaceVisibility(identity: WorkspaceNavigationIdentity): Record<WorkspaceModule, boolean> {
  const navigation = identity.navigation;
  const teamActive = identity.active_team_id != null;
  const observer = identity.active_team_read_only === true;

  return {
    dashboard: true,
    account: true,
    help: true,
    users: !teamActive && !observer && navigation?.users === true,
    roles: !observer && navigation?.roles === true,
    teams: (Array.isArray(identity.teams) && identity.can_use_instance === true) || (teamActive ? navigation?.users === true : Boolean(identity.teams?.length)),
    accessRequests: !observer && navigation?.access_requests === true,
    activity: !observer && navigation?.activity === true,
    auditTrail: !observer && navigation?.audit_trail === true,
    settings: navigation?.settings === true,
    diagnostics: navigation?.diagnostics === true,
  };
}

function createPaths(segment: string) {
  const prefix = segment ? `/${segment}` : '';
  return {
    register: `${prefix}/register`,
    login: `${prefix}/login`,
    forgotPassword: `${prefix}/forgot-password`,
    resetPassword: `${prefix}/reset-password`,
    teamInvitation: `${prefix}/accept-team-invitation`,
    dashboard: `${prefix}/dashboard`,
    activity: `${prefix}/activity`,
    auditTrail: `${prefix}/audit-trail`,
    users: `${prefix}/users`,
    roles: `${prefix}/roles`,
    teams: `${prefix}/teams`,
    accessRequests: `${prefix}/access-requests`,
    settings: `${prefix}/settings`,
    account: `${prefix}/account`,
    help: `${prefix}/help`,
    diagnostics: `${prefix}/diagnostics`,
  } as const;
}

export let workspacePaths = createPaths('');

export function configurePortalPaths(segment: string) {
  workspacePaths = createPaths(segment);
}

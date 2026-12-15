function createPaths(segment: string) {
  const prefix = segment ? `/${segment}` : '';
  return {
    login: `${prefix}/login`,
    forgotPassword: `${prefix}/forgot-password`,
    resetPassword: `${prefix}/reset-password`,
    invitation: `${prefix}/accept-invitation`,
    dashboard: `${prefix}/dashboard`,
    users: `${prefix}/users`,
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

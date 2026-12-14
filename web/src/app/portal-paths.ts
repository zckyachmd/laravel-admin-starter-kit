const prefix = typeof document === 'undefined'
  ? 'portal'
  : document.querySelector<HTMLMetaElement>('meta[name="portal-prefix"]')?.content || 'portal';

export const workspacePaths = {
  login: `/${prefix}/login`,
  forgotPassword: `/${prefix}/forgot-password`,
  resetPassword: `/${prefix}/reset-password`,
  invitation: `/${prefix}/accept-invitation`,
  dashboard: `/${prefix}/dashboard`,
  users: `/${prefix}/users`,
  diagnostics: `/${prefix}/diagnostics`,
} as const;

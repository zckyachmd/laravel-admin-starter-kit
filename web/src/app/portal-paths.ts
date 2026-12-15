import { authCapabilities } from '@/lib/api/auth-capabilities';

const prefix = authCapabilities().portal_prefix;

export const workspacePaths = {
  login: `/${prefix}/login`,
  forgotPassword: `/${prefix}/forgot-password`,
  resetPassword: `/${prefix}/reset-password`,
  invitation: `/${prefix}/accept-invitation`,
  dashboard: `/${prefix}/dashboard`,
  users: `/${prefix}/users`,
  settings: `/${prefix}/settings`,
  diagnostics: `/${prefix}/diagnostics`,
} as const;

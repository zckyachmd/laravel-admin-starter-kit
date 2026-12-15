import { authCapabilities } from '@/lib/api/auth-capabilities';

const segment = authCapabilities().portal_prefix;
const prefix = segment ? `/${segment}` : '';

export const workspacePaths = {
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

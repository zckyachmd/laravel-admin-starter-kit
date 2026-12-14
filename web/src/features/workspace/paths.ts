const prefix = typeof document === 'undefined'
  ? 'portal'
  : document.querySelector<HTMLMetaElement>('meta[name="portal-prefix"]')?.content || 'portal';

export const workspacePaths = {
  login: `/${prefix}/login`,
  dashboard: `/${prefix}/dashboard`,
  users: `/${prefix}/users`,
  diagnostics: `/${prefix}/diagnostics`,
} as const;

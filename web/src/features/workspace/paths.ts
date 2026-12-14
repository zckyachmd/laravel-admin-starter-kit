const prefix = typeof document === 'undefined'
  ? 'admin'
  : document.querySelector<HTMLMetaElement>('meta[name="portal-prefix"]')?.content || 'admin';

export const workspacePaths = {
  dashboard: '/dashboard',
  users: `/${prefix}/users`,
  diagnostics: `/${prefix}/diagnostics`,
} as const;

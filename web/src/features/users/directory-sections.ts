export const directorySectionIds = { roles: 'users-roles', accessRequests: 'users-access-requests' } as const;
type DirectorySection = keyof typeof directorySectionIds;

export function directorySectionHash(section: DirectorySection) {
  return `#${directorySectionIds[section]}` as const;
}

export function directorySectionFromHash(hash: string) {
  return Object.values(directorySectionIds).find((id) => hash === `#${id}`);
}

export const accountSections = ['profile', 'appearance', 'security', 'sessions'] as const;
export function accountSectionFromHash(hash: string) {
  return accountSections.find((section) => hash === `#account-${section}`);
}

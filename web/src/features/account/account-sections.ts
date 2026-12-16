export const accountSections = ['profile', 'appearance', 'security', 'sessions'] as const;
export type AccountSection = (typeof accountSections)[number];

export function accountSectionId(section: AccountSection) {
  return `account-${section}` as const;
}

export function accountSectionHash(section: AccountSection) {
  return `#${accountSectionId(section)}` as const;
}

export function accountSectionFromHash(hash: string) {
  return accountSections.find((section) => hash === accountSectionHash(section));
}

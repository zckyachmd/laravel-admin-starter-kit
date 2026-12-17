import type { Locale } from '@/locales';

const key = 'starter:public-app-name';
let publicName = '';

function valid(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 120
    && value !== '' && value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value);
}

export function rememberPublicAppName(value: unknown): void {
  if (!valid(value)) return;
  publicName = value;
  try { localStorage.setItem(key, value); } catch { /* The current page still knows the name. */ }
}

export function knownPublicAppName(): string | undefined {
  if (publicName) return publicName;
  try {
    const saved = localStorage.getItem(key);
    if (valid(saved)) return saved;
  } catch { /* First visit or restricted storage. */ }
}

export function publicAppName(locale: Locale): string {
  return knownPublicAppName() ?? (locale === 'id' ? 'Aplikasi' : 'Application');
}

export const publicBrandLogo: string | undefined = import.meta.env.PUBLIC_BRAND_LOGO;
export const publicBrandTagline: string | undefined = import.meta.env.VITE_BRAND_TAGLINE;

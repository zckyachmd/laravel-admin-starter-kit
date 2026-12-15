import type { Locale } from '@/locales';

export const passwordVisibilityCopy = {
  en: { show: 'Show password', hide: 'Hide password' },
  id: { show: 'Tampilkan kata sandi', hide: 'Sembunyikan kata sandi' },
} satisfies Record<Locale, { show: string; hide: string }>;

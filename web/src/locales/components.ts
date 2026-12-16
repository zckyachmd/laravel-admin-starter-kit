import type { Locale } from '@/locales';
import * as en from './en/components';
import * as id from './id/components';

export const passwordVisibilityCopy = { en: en.passwordVisibilityCopy, id: id.passwordVisibilityCopy } satisfies Record<Locale, { show: string; hide: string }>;

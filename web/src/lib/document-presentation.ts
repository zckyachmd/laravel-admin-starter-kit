import { useLayoutEffect } from 'react';
import type { Locale } from '@/locales';
import { publicAppName } from './public-brand';

export function useDocumentPresentation(pageTitle: string | undefined, locale: Locale) {
  useLayoutEffect(() => {
    if (!pageTitle) return;
    document.documentElement.lang = locale;
    document.title = pageTitle + ' - ' + publicAppName(locale);
  }, [locale, pageTitle]);
}

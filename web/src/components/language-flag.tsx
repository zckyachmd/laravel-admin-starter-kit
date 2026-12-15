import type { Locale } from '@/locales';

export function LanguageFlag({ locale }: { locale: Locale }) {
  const dimensions = { 'aria-hidden': true, width: 20, height: 14, viewBox: '0 0 20 14', className: 'portal-auth-flag' } as const;
  if (locale === 'id') return (
    <svg {...dimensions}><path fill="#fff" d="M0 0h20v14H0z" /><path fill="#d6202b" d="M0 0h20v7H0z" /></svg>
  );

  return (
    <svg {...dimensions}>
      <path fill="#18366c" d="M0 0h20v14H0z" />
      <path stroke="#fff" strokeWidth="3.1" d="m0 0 20 14M20 0 0 14" />
      <path stroke="#ce2841" strokeWidth="1.15" d="m0 0 20 14M20 0 0 14" />
      <path stroke="#fff" strokeWidth="4.8" d="M10 0v14M0 7h20" />
      <path stroke="#ce2841" strokeWidth="2.7" d="M10 0v14M0 7h20" />
    </svg>
  );
}

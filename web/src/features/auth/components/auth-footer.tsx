import { knownPublicAppName } from '@/lib/public-brand';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';

export function AuthFooter({ locale }: { locale: Locale }) {
  const name = knownPublicAppName();
  const support = import.meta.env.VITE_SUPPORT_EMAIL;
  return <footer className="auth-footer">
    <span>{name && `© ${new Date().getFullYear()} ${name}`}</span>
    {support && <a href={`mailto:${support}`}>{authCopy[locale].contactAdmin}</a>}
  </footer>;
}

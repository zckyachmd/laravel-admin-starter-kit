import { authCapabilities } from '@/lib/api/auth-capabilities';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';

export function AuthFooter({ locale }: { locale: Locale }) {
  const support = import.meta.env.VITE_SUPPORT_EMAIL;
  return <footer className="auth-footer">
    <span>© {new Date().getFullYear()} {authCapabilities().app_name}</span>
    {support && <a href={`mailto:${support}`}>{authCopy[locale].contactAdmin}</a>}
  </footer>;
}

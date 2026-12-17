import { useLayoutEffect, useState } from 'react';
import { usePortalLocation, usePortalNavigate, usePortalSearchParams } from '@/lib/portal-routing';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { workspacePaths } from '../../../app/portal-paths';
import { requestPasswordReset, submitReset } from '../api/password-recovery-api';
import { RequestPasswordResetForm, ResetPasswordForm } from '../components/password-recovery-forms';
import { parseRecoveryFragment } from '../password-recovery';

export function PasswordRecoveryPage({ mode }: { mode: 'request' | 'reset' }) {
  const [search, setSearch] = usePortalSearchParams();
  const navigate = usePortalNavigate();
  const location = usePortalLocation();
  const language = parseLocale(search.get('lang'));
  const locale = useAuthLocale(language);
  const [link] = useState(() => mode === 'reset' ? parseRecoveryFragment(window.location.hash) : null);

  useLayoutEffect(() => {
    if (mode === 'reset' && window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [mode]);

  const goTo = (path: string) => navigate(path + (language ? `?lang=${language}` : ''), { replace: true, viewTransition: true });
  const navigation = {
    locale,
    onBack: () => { void goTo(workspacePaths.login); },
    onChangeLocale: (next: Locale) => {
      rememberAuthLocale(next);
      if (!language) return;
      setSearch((current) => {
        const params = new URLSearchParams(current);
        params.set('lang', next);
        return params;
      }, { replace: true, state: location.state });
    },
  };

  return mode === 'reset'
    ? <ResetPasswordForm {...navigation} link={link} reset={submitReset} onRequestNewLink={() => { void goTo(workspacePaths.forgotPassword); }} />
    : <RequestPasswordResetForm {...navigation} request={requestPasswordReset} />;
}

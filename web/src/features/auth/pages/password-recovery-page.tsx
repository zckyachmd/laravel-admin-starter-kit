import { useLayoutEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { defaultLocale, parseLocale, type Locale } from '@/locales';
import { workspacePaths } from '../../../app/portal-paths';
import { requestPasswordReset, submitReset } from '../api/password-recovery-api';
import { RequestPasswordResetForm, ResetPasswordForm } from '../components/password-recovery-forms';
import { parseRecoveryFragment } from '../password-recovery';

export function PasswordRecoveryPage({ mode }: { mode: 'request' | 'reset' }) {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const language = parseLocale(search.get('lang'));
  const locale = language ?? defaultLocale;
  const [link] = useState(() => mode === 'reset' ? parseRecoveryFragment(window.location.hash) : null);

  useLayoutEffect(() => {
    if (mode === 'reset' && window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [mode]);

  const goTo = (path: string) => navigate(path + (language === 'id' ? '?lang=id' : ''), { replace: true });
  const navigation = {
    locale,
    onBack: () => { void goTo(workspacePaths.login); },
    onChangeLocale: (next: Locale) => {
      setSearch((current) => {
        const params = new URLSearchParams(current);
        params.set('lang', next);
        return params;
      }, { replace: true });
    },
  };

  return mode === 'reset'
    ? <ResetPasswordForm {...navigation} link={link} reset={submitReset} onRequestNewLink={() => { void goTo(workspacePaths.forgotPassword); }} />
    : <RequestPasswordResetForm {...navigation} request={requestPasswordReset} />;
}

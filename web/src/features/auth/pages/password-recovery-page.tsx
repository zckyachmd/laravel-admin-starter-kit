import { useLayoutEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { defaultLocale, parseLocale } from '@/locales';
import { workspacePaths } from '../../../app/portal-paths';
import { requestPasswordReset, submitReset } from '../api/password-recovery-api';
import { RequestPasswordResetForm, ResetPasswordForm } from '../components/password-recovery-forms';
import { parseRecoveryFragment } from '../password-recovery';

export function PasswordRecoveryPage({ mode }: { mode: 'request' | 'reset' }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const language = parseLocale(search.get('lang'));
  const locale = language ?? defaultLocale;
  const [link] = useState(() => mode === 'reset' ? parseRecoveryFragment(window.location.hash) : null);

  useLayoutEffect(() => {
    if (mode === 'reset' && window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [mode]);

  const back = () => navigate(workspacePaths.login + (language === 'id' ? '?lang=id' : ''), { replace: true });

  return mode === 'reset'
    ? <ResetPasswordForm locale={locale} onBack={back} link={link} reset={submitReset} />
    : <RequestPasswordResetForm locale={locale} onBack={back} request={requestPasswordReset} />;
}

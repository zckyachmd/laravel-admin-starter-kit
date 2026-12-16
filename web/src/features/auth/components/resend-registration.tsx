import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { ApiHttpError } from '@/lib/api/errors';
import { useAuthCooldown } from '../hooks/use-auth-cooldown';
import { canResendRegistration, resendRegistration } from '../api/registration-api';

export function ResendRegistration({ locale, children }: { locale: Locale; children?: ReactNode }) {
  const [available, setAvailable] = useState<'available' | 'unavailable' | null>();
  const [busy, setBusy] = useState(false);
  const cooldown = useAuthCooldown(locale);
  const id = locale === 'id';
  useEffect(() => {
    const controller = new AbortController();
    void canResendRegistration(controller.signal).then((canResend) => {
      if (!controller.signal.aborted) setAvailable(canResend);
    }).catch(() => { if (!controller.signal.aborted) setAvailable(null); });
    return () => controller.abort();
  }, []);

  async function resend() {
    if (!cooldown.begin()) return;
    setBusy(true);
    try {
      await resendRegistration();
      if (!cooldown.isActive()) return;
      toast.success(id ? 'Tautan verifikasi diminta.' : 'Verification email requested.');
    } catch (error) {
      if (!cooldown.isActive() || cooldown.observe(error)) return;
      if (error instanceof ApiHttpError && error.status === 419) toast.error(authCopy[locale].csrf);
      else toast.error(id ? 'Tautan belum bisa dikirim.' : 'Could not request a verification email.');
    } finally {
      cooldown.finish();
      if (cooldown.isActive()) setBusy(false);
    }
  }
  return <>
    {children}
    {available === 'available' && <Button variant="ghost" disabled={busy || cooldown.coolingDown} onClick={() => void resend()}>
      {id ? 'Minta email verifikasi (opsional)' : 'Request verification email (optional)'}
    </Button>}
  </>;
}

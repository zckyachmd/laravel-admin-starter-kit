import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/locales';
import { canResendRegistration, resendRegistration } from '../api/registration-api';

export function ResendRegistration({ locale, children }: { locale: Locale; children?: ReactNode }) {
  const [available, setAvailable] = useState<'available' | 'unavailable' | null>();
  const [busy, setBusy] = useState(false);
  const id = locale === 'id';
  useEffect(() => {
    const controller = new AbortController();
    void canResendRegistration(controller.signal).then((canResend) => {
      if (!controller.signal.aborted) setAvailable(canResend);
    }).catch(() => { if (!controller.signal.aborted) setAvailable(null); });
    return () => controller.abort();
  }, []);

  async function resend() {
    setBusy(true);
    try {
      if (!await resendRegistration()) throw new Error('Verification unavailable');
      toast.success(id ? 'Tautan verifikasi diminta.' : 'Verification email requested.');
    } catch {
      toast.error(id ? 'Tautan belum bisa dikirim.' : 'Could not request a verification email.');
    } finally { setBusy(false); }
  }
  return <>
    {children}
    {available === 'available' && <Button variant="ghost" disabled={busy} onClick={() => void resend()}>
      {id ? 'Kirim ulang email verifikasi (opsional)' : 'Resend verification email (optional)'}
    </Button>}
  </>;
}

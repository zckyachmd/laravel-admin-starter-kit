import { ApiHttpError } from '@/lib/api/errors';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { readDiagnostics } from './diagnostics-api';

export const diagnosticsTitle = { en: 'Diagnostics', id: 'Diagnostik' };

const copy = {
  en: {
    description: 'Check whether this workspace can reach the application. This does not check database health.',
    refresh: 'Check now',
    idle: 'No check has run yet.',
    pending: 'Checking the application…',
    ok: 'Application responded.',
    database: 'Database: not checked.',
    failed: 'The application check did not complete. Check your connection, then try again.',
    denied: 'You no longer have access to diagnostics.',
  },
  id: {
    description: 'Periksa apakah ruang kerja ini dapat menghubungi aplikasi. Pemeriksaan ini tidak menilai kondisi basis data.',
    refresh: 'Periksa sekarang',
    idle: 'Pemeriksaan belum dijalankan.',
    pending: 'Sedang memeriksa aplikasi…',
    ok: 'Aplikasi merespons.',
    database: 'Basis data: tidak diperiksa.',
    failed: 'Pemeriksaan tidak selesai. Periksa koneksi, lalu coba lagi.',
    denied: 'Anda tidak lagi memiliki akses ke diagnostik.',
  },
};

export function Diagnostics({ locale, expireSession }: { locale: keyof typeof copy; expireSession: () => void }) {
  const t = copy[locale];
  const [state, setState] = useState<'idle' | 'pending' | 'ok' | 'failed' | 'denied'>('idle');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function check() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('pending');
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      await readDiagnostics(controller.signal);
      if (request.current === controller) setState('ok');
    } catch (error) {
      if (request.current !== controller) return;
      if (error instanceof ApiHttpError && error.status === 401) {
        expireSession();
        setState('idle');
      } else {
        setState(error instanceof ApiHttpError && error.status === 403 ? 'denied' : 'failed');
      }
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <>
      <h1 className="portal-title">{diagnosticsTitle[locale]}</h1>
      <p className="portal-muted">{t.description}</p>
      <section className="portal-panel mt-6" aria-label={diagnosticsTitle[locale]}>
        <Button variant="secondary" aria-disabled={state === 'pending'} aria-busy={state === 'pending'} onClick={() => void check()}>{t.refresh}</Button>
        <p className="mt-4" role="status">{state === 'idle' || state === 'pending' || state === 'ok' ? t[state] : ''}</p>
        {state === 'ok' && <p className="portal-muted">{t.database}</p>}
        {(state === 'failed' || state === 'denied') && <p className="portal-error" role="alert">{t[state]}</p>}
      </section>
    </>
  );
}

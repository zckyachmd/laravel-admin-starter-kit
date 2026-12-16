import { Alert, AlertDescription } from '@/components/ui/alert';
import { diagnosticsCopy as copy, diagnosticsTitle } from '@/locales/diagnostics';
export { diagnosticsTitle } from '@/locales/diagnostics';
import { ApiHttpError } from '@/lib/api/errors';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { readDiagnostics } from './diagnostics-api';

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
      <h1 className="ui-title">{diagnosticsTitle[locale]}</h1>
      <p className="ui-muted">{t.description}</p>
      <section className="ui-panel mt-6" aria-label={diagnosticsTitle[locale]}>
        <Button variant="secondary" aria-disabled={state === 'pending'} aria-busy={state === 'pending'} onClick={() => void check()}>{t.refresh}</Button>
        <p className="mt-4" role="status">{state === 'idle' || state === 'pending' || state === 'ok' ? t[state] : ''}</p>
        {state === 'ok' && <p className="ui-muted">{t.database}</p>}
        {(state === 'failed' || state === 'denied') && <Alert className="mt-2" variant="destructive"><AlertDescription>{t[state]}</AlertDescription></Alert>}
      </section>
    </>
  );
}

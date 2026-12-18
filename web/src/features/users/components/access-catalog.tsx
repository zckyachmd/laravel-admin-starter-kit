import { ChevronDownIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { accessCatalogCopy as copy } from '@/locales/users';
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import type { Locale } from '@/locales';

type Catalog = operations['readPortalAccessCatalog']['responses'][200]['content']['application/json']['data'];

export function AccessCatalog({ locale, expireSession, accountId, initiallyOpen = false }: {
  locale: Locale; accountId: number; expireSession: () => void; initiallyOpen?: boolean;
}) {
  const t = copy[locale];
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <section className="roles-card ui-panel" aria-label={t.title}>
      <h2 className="roles-heading"><button type="button" className="roles-baseline-toggle" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>{t.title}<ChevronDownIcon aria-hidden="true" size={14} /></button></h2>
      <div id={id} hidden={!open}>
        {open && <AccessCatalogContent accountId={accountId} locale={locale} expireSession={expireSession} />}
      </div>
    </section>
  );
}

function AccessCatalogContent({ locale, expireSession, accountId }: { locale: Locale; accountId: number; expireSession: () => void }) {
  const t = copy[locale];
  const [result, setResult] = useState<Catalog | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    const controller = new AbortController();
    api.GET('/api/v1/access-catalog', { signal: controller.signal }).then(({ response, data }) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) expire();
      else setResult(data?.data ?? 'failed');
    }).catch(() => {
      if (!controller.signal.aborted) setResult('failed');
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <p className="text-sm text-[var(--muted)]">{t.description}</p>
      {!result && <p role="status">{t.loading}</p>}
      {result === 'failed' ? (
        <Alert variant="destructive" className="mt-2">
          <AlertDescription>{t.failed}</AlertDescription>
          <AlertAction><button className="ui-button-secondary" type="button" onClick={() => {
            setResult(undefined);
            setAttempt((current) => current + 1);
          }}>{t.retry}</button></AlertAction>
        </Alert>
      ) : result && (
        <table className="roles-baseline-table" aria-label={t.title}>
          <thead><tr>
            <th scope="col" className="pb-2 pr-2">{t.role}</th>
            <th scope="col" className="pb-2 pr-2">{t.signIn}</th>
            <th scope="col" className="pb-2">{t.adminAccess}</th>
          </tr></thead>
          <tbody>{result.map((item) => (
            <tr key={item.role} className="border-t border-[var(--line)] align-top">
              <th scope="row" className="py-2 pr-2">{t[item.role]}</th>
              <td className="py-2 pr-2">{item.sign_in ? t.yes : t.no}</td>
              <td className="py-2">{item.portal_access ? t.yes : t.no}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}

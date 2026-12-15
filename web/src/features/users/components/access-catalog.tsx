import { useEffect, useEffectEvent, useId, useState } from 'react';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import type { AuthLocale } from '../../auth';
import { RoleManagement } from './role-management';

type Catalog = operations['readPortalAccessCatalog']['responses'][200]['content']['application/json']['data'];

const copy = {
  en: {
    title: 'Role access', description: 'Built-in access rules for enabled accounts. Disabled accounts cannot sign in.',
    role: 'Role', admin: 'Admin', member: 'Member', signIn: 'Sign in', adminAccess: 'Use the admin portal',
    yes: 'Allowed', no: 'Not allowed', loading: 'Checking access…', failed: 'Could not load role access.', retry: 'Try again',
  },
  id: {
    title: 'Akses peran', description: 'Aturan akses bawaan untuk akun aktif. Akun nonaktif tidak dapat masuk.',
    role: 'Peran', admin: 'Admin', member: 'Anggota', signIn: 'Masuk', adminAccess: 'Menggunakan portal admin',
    yes: 'Diizinkan', no: 'Tidak diizinkan', loading: 'Memeriksa akses…', failed: 'Akses peran tidak dapat dimuat.', retry: 'Coba lagi',
  },
};

export function AccessCatalog({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
  const t = copy[locale];
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-4">
      <button type="button" className="portal-secondary" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>{t.title}</button>
      <div id={id} hidden={!open}>
        {open && <AccessCatalogContent locale={locale} expireSession={expireSession} />}
      </div>
    </div>
  );
}

function AccessCatalogContent({ locale, expireSession }: { locale: AuthLocale; expireSession: () => void }) {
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
    <section className="portal-panel mt-4" aria-label={t.title}>
      <p className="text-sm text-[var(--muted)]">{t.description}</p>
      {!result && <p role="status">{t.loading}</p>}
      {result === 'failed' ? (
        <div className="mt-2">
          <p role="alert" className="portal-error">{t.failed}</p>
          <button className="portal-secondary mt-2" type="button" onClick={() => {
            setResult(undefined);
            setAttempt((current) => current + 1);
          }}>{t.retry}</button>
        </div>
      ) : result && (
        <table className="mt-3 w-full text-left" aria-label={t.title}>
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
      <RoleManagement locale={locale} expireSession={expireSession} />
    </section>
  );
}

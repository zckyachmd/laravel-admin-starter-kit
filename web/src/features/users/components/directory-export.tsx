import { ApiHttpError } from '@/lib/api/errors';
import { type Locale } from '@/locales';
import { usersDirectoryCopy as copy } from '@/locales/users-directory';
import { useLayoutEffect, useRef, useState } from 'react';
import { downloadUsersExport, usersQuery } from '../api/users-api';

export function DirectoryExport({ locale, q, status, expireSession }: Pick<ReturnType<typeof usersQuery>, 'q' | 'status'> & {
  locale: Locale; expireSession: () => void;
}) {
  const t = copy[locale];
  const request = useRef<AbortController | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLayoutEffect(() => () => request.current?.abort(), []);

  async function exportCsv() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(undefined);
    try {
      await downloadUsersExport({ q, status }, controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) expireSession();
      else setError(status === 422 ? t.exportLimit : t.exportFailed);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div>
      <button type="button" className="portal-secondary" disabled={pending} onClick={() => void exportCsv()}>
        {pending ? t.exporting : t.export}
      </button>
      {error && <p className="portal-error mt-2" role="alert">{error}</p>}
    </div>
  );
}

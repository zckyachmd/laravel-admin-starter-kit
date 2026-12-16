import { DownloadIcon, SheetIcon, FileTextIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { useLayoutEffect, useRef, useState } from 'react';
import { downloadUsersExport, type ExportFormat, type UsersQuery } from '../api/users-api';

export function DirectoryExport({ locale, query, expireSession, total }: {
  locale: Locale; query: UsersQuery; expireSession: () => void; total?: number;
}) {
  const ui = directoryUi[locale];
  const t = usersDirectoryCopy[locale];
  const request = useRef<AbortController | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<ExportFormat>();
  const [error, setError] = useState<string>();
  useLayoutEffect(() => () => request.current?.abort(), []);

  async function download(format: ExportFormat) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(format);
    setError(undefined);
    try {
      await downloadUsersExport(query, controller.signal, format);
      if (!controller.signal.aborted) setOpen(false);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) expireSession();
      else setError(status === 422 ? t.exportLimit : ui.exportFailed);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setPending(undefined);
    }
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (!next && pending) return;
    setOpen(next);
    setError(undefined);
  }}>
    <DialogTrigger asChild><Button variant="secondary"><DownloadIcon size={16} aria-hidden="true" />{ui.export}</Button></DialogTrigger>
    <DialogContent className="users-dialog" placement="responsive">
      <DialogHeader title={ui.exportTitle} closeLabel={ui.close} />
      <div className="users-dialog-body">
        <DialogDescription className="ui-muted">{ui.exportScope}
          {total !== undefined && <span className="users-export-results"> · {ui.results(new Intl.NumberFormat(locale).format(total))}</span>}
        </DialogDescription>
        <div className="users-dialog-options">
          <Button variant="secondary" disabled={Boolean(pending)} onClick={() => void download('csv')}>
            <FileTextIcon size={16} aria-hidden="true" />{pending === 'csv' ? ui.downloading : ui.csv}
          </Button>
          <Button variant="secondary" disabled={Boolean(pending)} onClick={() => void download('xlsx')}>
            <SheetIcon size={16} aria-hidden="true" />{pending === 'xlsx' ? ui.downloading : ui.xlsx}
          </Button>
        </div>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      </div>
    </DialogContent>
  </Dialog>;
}

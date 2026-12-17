import { ChevronDownIcon, DownloadIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ActionMenu } from '@/components/action-menu';
import { Button } from '@/components/ui/button';
import { showAppToast } from '@/lib/app-toast';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { userExportsCopy } from '@/locales/user-exports';
import { requestDirectoryExport, type UserExportFilters, type UserExportFormat } from '../api/users-exports-api';

const acknowledgedExports = new Set<string>();

export function UsersExportMenu({ query, accountId, total, filterCount, locale, expireSession }: {
  query: UserExportFilters; accountId: number; total?: number; filterCount: number; locale: Locale; expireSession?: () => void;
}) {
  const copy = userExportsCopy[locale];
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController>(undefined);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => () => active.current?.abort(), [accountId]);

  async function queue(format: UserExportFormat) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const result = await requestDirectoryExport(query, format, locale, accountId, controller.signal);
      const key = `${accountId}:${result.id}`;
      if (!controller.signal.aborted && !acknowledgedExports.has(key)) {
        acknowledgedExports.add(key);
        if (acknowledgedExports.size > 128) acknowledgedExports.delete(acknowledgedExports.values().next().value!);
        showAppToast(copy.queued, { description: copy.queuedHint });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401 && expireSession) expireSession();
      else toast.error(status === 429 ? copy.tooMany : status === 409 || status === 419 ? copy.sessionChanged : copy.requestFailed);
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  const number = new Intl.NumberFormat(locale);
  return <>
    <Button ref={trigger} type="button" variant="secondary" className="users-toolbar-action users-export-trigger" aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? id : undefined} aria-busy={pending} aria-disabled={pending || undefined}
      onClick={() => { if (!pending) setOpen((next) => !next); }}>
      <DownloadIcon size={16} aria-hidden="true" />{copy.menu}<ChevronDownIcon size={14} aria-hidden="true" className="users-toolbar-chevron" />
    </Button>
    {open && trigger.current && <ActionMenu
      className="users-export-options" id={id} anchor={trigger.current} label={copy.menu}
      close={(restore) => { setOpen(false); if (restore) trigger.current?.focus({ preventScroll: true }); }}
      items={(['csv', 'xlsx'] as const).map((format) => ({
        id: format, label: copy[format], select: () => { trigger.current?.focus({ preventScroll: true }); void queue(format); },
      }))}
      footer={copy.summary(total === undefined ? undefined : number.format(total), number.format(filterCount))}
    />}
  </>;
}

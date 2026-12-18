import { ChevronDownIcon, DownloadIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { showAppToast } from '@/lib/app-toast';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { directoryColumnLabels } from '../lib/directory-columns';
import { userExportsCopy } from '@/locales/user-exports';
import { requestDirectoryExport, type UserExportColumn, type UserExportFilters, type UserExportFormat } from '../api/users-exports-api';

const acknowledgedExports = new Set<string>();

export function UsersExportMenu({ query, accountId, total, locale, columns, visibleDisplayFields, expireSession }: {
  query: UserExportFilters; columns: UserExportColumn[]; visibleDisplayFields: readonly ('teams' | 'security')[]; accountId: number; total?: number; locale: Locale; expireSession?: () => void;
}) {
  const copy = userExportsCopy[locale];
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
      const result = await requestDirectoryExport(query, format, locale, accountId, controller.signal, columns);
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
  const labels: Record<UserExportColumn, string> = { name: copy.exportName, account_status: copy.exportStatus, application_role: copy.exportRole };
  const fieldLabels = directoryColumnLabels(locale);
  const list = new Intl.ListFormat(locale);
  return <DropdownMenu open={open} onOpenChange={(next) => { if (!next || !active.current) setOpen(next); }} modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="secondary" className="users-toolbar-action users-export-trigger"
        aria-busy={pending} aria-disabled={pending || undefined}>
        <DownloadIcon size={16} aria-hidden="true" />{copy.menu}<ChevronDownIcon size={14} aria-hidden="true" className="users-toolbar-chevron" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="users-export-options" loop
      onKeyDown={(event) => { if (event.key === 'Tab') { event.preventDefault(); setOpen(false); } }}>
      <DropdownMenuGroup>
        {(['csv', 'xlsx'] as const).map((format) => (
          <DropdownMenuItem key={format} aria-label={copy[format]} onSelect={() => { void queue(format); }}>{format.toUpperCase()}</DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
      <DropdownMenuLabel className="users-export-summary">
        <span className="users-export-count">
          {total !== undefined && <><span>{copy.summary(number.format(total), total)}</span><span aria-hidden="true"> · </span></>}
          <span>{copy.columnCount(number.format(columns.length), columns.length === 1)}</span>
        </span>
        <span>{list.format(columns.map((column) => labels[column]))}</span>
        {visibleDisplayFields.length > 0 && <span>{copy.displayOnly(list.format(visibleDisplayFields.map((field) => fieldLabels[field])))}</span>}
      </DropdownMenuLabel>
    </DropdownMenuContent>
  </DropdownMenu>;
}

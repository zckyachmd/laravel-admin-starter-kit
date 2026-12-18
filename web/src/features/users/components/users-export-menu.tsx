import { ChevronDownIcon, DownloadIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { showAppToast } from '@/lib/app-toast';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { userExportsCopy } from '@/locales/user-exports';
import { requestDirectoryExport, type UserExportColumn, type UserExportFilters, type UserExportFormat } from '../api/users-exports-api';

const acknowledgedExports = new Set<string>();

export function UsersExportMenu({ query, accountId, total, locale, columns, expireSession, unavailable = false }: {
  query: UserExportFilters; columns: UserExportColumn[]; accountId: string; total?: number; locale: Locale; expireSession?: () => void; unavailable?: boolean;
}) {
  const copy = userExportsCopy[locale];
  const active = useRef<AbortController>(undefined);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => () => active.current?.abort(), [accountId]);

  async function queue(format: UserExportFormat) {
    if (unavailable || active.current) return;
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
  return <DropdownMenu open={open && !unavailable} onOpenChange={(next) => { if (!next || (!unavailable && !active.current)) setOpen(next); }} modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="secondary" className="users-toolbar-action users-export-trigger"
        aria-busy={pending} aria-disabled={pending || unavailable || undefined}>
        <DownloadIcon size={16} aria-hidden="true" />{copy.menu}<ChevronDownIcon size={14} aria-hidden="true" className="users-toolbar-chevron" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={5} className="users-export-options" loop
      onKeyDown={(event) => { if (event.key === 'Tab') { event.preventDefault(); setOpen(false); } }}>
      <DropdownMenuGroup>
        {(['csv', 'xlsx'] as const).map((format) => (
          <DropdownMenuItem key={format} aria-label={copy[format]} onSelect={() => { void queue(format); }}>{format.toUpperCase()}</DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
      {total !== undefined && <DropdownMenuLabel className="users-export-summary">
        {copy.summary(number.format(total), total)}
      </DropdownMenuLabel>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

import { useEffect, useRef, useState } from 'react';
import { ChevronsUpDownIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { AccessRequestMonitor } from '@/features/access-requests/components/access-request-monitor';
import type { Identity } from '@/features/auth';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { selectActiveTeam } from '../api/team-session-api';

const labels = {
  en: {
    title: 'Switch team', close: 'Close', help: 'Your account stays signed in. Access is checked separately for each team.',
    instance: 'Application', readOnly: 'Read only', none: 'No active team', active: 'Active team', unavailable: 'This team is no longer available. Refresh the page to check your access.',
    failed: 'We couldn’t change teams. Try again.',
  },
  id: {
    title: 'Ganti tim', close: 'Tutup', help: 'Anda tetap masuk. Akses diperiksa terpisah untuk setiap tim.',
    instance: 'Aplikasi', readOnly: 'Hanya baca', none: 'Belum ada tim aktif', active: 'Tim aktif', unavailable: 'Tim ini sudah tidak tersedia. Muat ulang halaman untuk memeriksa akses.',
    failed: 'Tim belum berhasil diganti. Coba lagi.',
  },
};

export function TeamSwitcher({ identity, locale, disabled, updateIdentity, expireSession }: {
  identity: Identity;
  locale: Locale;
  disabled: boolean;
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
}) {
  const t = labels[locale];
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<number | null>();
  const [error, setError] = useState<'unavailable' | 'failed'>();
  const mutation = useRef<AbortController>(null);
  useEffect(() => () => mutation.current?.abort(), []);

  async function choose(teamId: number | null) {
    if (disabled || mutation.current || teamId === (identity.active_team_id ?? null)) return;
    const controller = new AbortController();
    mutation.current = controller;
    setPending(teamId);
    setError(undefined);
    try {
      const selected = await selectActiveTeam(teamId, controller.signal);
      if (controller.signal.aborted) return;
      updateIdentity({ ...identity, ...selected, active_team_name: selected.active_team_name, active_team_read_only: selected.active_team_read_only });
      setOpen(false);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) expireSession();
      else setError(status === 403 || status === 404 ? 'unavailable' : 'failed');
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setPending(undefined);
      }
    }
  }

  const teamName = identity.can_use_instance && identity.active_team_id == null
    ? t.instance : identity.active_team_name?.trim() || t.none;
  const initials = teamName.split(/\s+/, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase(locale);

  return <Dialog open={open} onOpenChange={(next) => {
    if (mutation.current) return;
    setOpen(next);
    if (!next) setError(undefined);
  }}>
    <DialogTrigger asChild>
      <Button variant="ghost" className="portal-active-team w-full text-left" aria-label={`${t.title}: ${teamName}`} disabled={disabled}>
        <span className="portal-team-mark" aria-hidden="true">{initials}</span>
        <span className="portal-nav-name min-w-0 truncate">{teamName}</span>
        <ChevronsUpDownIcon className="portal-nav-name ms-auto size-4 shrink-0" aria-hidden="true" />
      </Button>
    </DialogTrigger>
    <DialogContent placement="responsive">
      <DialogHeader title={t.title} closeLabel={t.close} />
      <DialogDescription className="text-sm">{t.help}</DialogDescription>
      {error && <Alert variant="destructive"><AlertDescription>{t[error]}</AlertDescription></Alert>}
        <ul className="grid max-h-72 gap-1 overflow-y-auto" aria-busy={pending !== undefined}>
          {identity.can_use_instance && <li>
            <Button variant="secondary" className="w-full justify-start" disabled={identity.active_team_id == null || pending !== undefined || disabled}
              aria-current={identity.active_team_id == null ? 'true' : undefined} onClick={() => void choose(null)}>{t.instance}</Button>
          </li>}
          {identity.teams?.map((team) => {
            const active = team.id === identity.active_team_id;
            return <li key={team.id}>
              <Button variant="secondary" className="flex w-full justify-between gap-3 text-left" disabled={active || pending !== undefined || disabled}
                aria-current={active ? 'true' : undefined} onClick={() => void choose(team.id)}>
                <span className="min-w-0 wrap-anywhere">{team.name}</span>
                {(team.read_only || active) && <span className="shrink-0 text-xs">{team.read_only ? t.readOnly : t.active}</span>}
              </Button>
            </li>;
          })}
        </ul>
        {identity.active_team_id && !identity.active_team_read_only && <AccessRequestMonitor key={identity.active_team_id} teamId={identity.active_team_id}
          locale={locale} expireSession={expireSession} />}
    </DialogContent>
  </Dialog>;
}

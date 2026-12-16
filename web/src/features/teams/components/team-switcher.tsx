import { useEffect, useId, useRef, useState } from 'react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import { ArrowLeftIcon, CheckIcon, ChevronsUpDownIcon, Loader2Icon, XIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { Identity } from '@/features/auth';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { teamSwitcherCopy } from '@/locales/teams';
import { usePortalMobile } from '@/layouts/use-portal-mobile';
import { selectActiveTeam } from '../api/team-session-api';
import './team-switcher.css';

function initials(name: string, locale: Locale) {
  return name.trim().split(/\s+/, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase(locale);
}

export function TeamSwitcher({ identity, locale, disabled, updateIdentity, expireSession }: {
  identity: Identity;
  locale: Locale;
  disabled: boolean;
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
}) {
  const t = teamSwitcherCopy[locale];
  const mobile = usePortalMobile();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<number | null>();
  const toasterId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const failureToast = useRef<string | number>(undefined);
  const drawer = () => trigger.current?.closest('dialog');
  const mutation = useRef<AbortController>(null);
  useEffect(() => {
    const parent = trigger.current?.closest('dialog');
    function closeDrawerView() {
      setOpen(false);
      if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
    }
    parent?.addEventListener('close', closeDrawerView);
    return () => {
      parent?.removeEventListener('close', closeDrawerView);
      mutation.current?.abort();
    };
  }, []);

  async function choose(teamId: number | null) {
    if (disabled || mutation.current || teamId === (identity.active_team_id ?? null)) return;
    const controller = new AbortController();
    mutation.current = controller;
    setPending(teamId);
    if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
    try {
      const selected = await selectActiveTeam(teamId, controller.signal);
      if (controller.signal.aborted) return;
      updateIdentity({ ...identity, ...selected, active_team_name: selected.active_team_name, active_team_read_only: selected.active_team_read_only });
      drawer()?.close();
      setOpen(false);
      toast.success(t.changed, { description: selected.active_team_name ?? t.instance });
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401) expireSession();
      else {
        const retryable = status !== 403 && status !== 404;
        failureToast.current = toast.error(t.failed, {
          description: retryable ? t.unchanged : t.unavailable,
          toasterId: drawer() ? toasterId : undefined,
          action: retryable ? { label: t.retry, onClick: () => void choose(teamId) } : undefined,
        });
      }
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setPending(undefined);
      }
    }
  }

  const teamName = identity.can_use_instance && identity.active_team_id == null
    ? t.instance : identity.active_team_name?.trim() || t.none;

  const choices = [
    ...(identity.can_use_instance ? [{ id: null, name: t.instance, read_only: false }] : []),
    ...(identity.teams ?? []),
  ];
  const currentId = identity.active_team_id ?? null;
  const canSwitch = choices.some(({ id }) => id !== currentId);

  if (!canSwitch) return <div className="portal-active-team" role="group" aria-label={`${t.active}: ${teamName}`} title={teamName}>
    <span className="portal-team-mark" aria-hidden="true">{initials(teamName, locale)}</span>
    <span className="portal-nav-name">{teamName}</span>
  </div>;

  function changeOpen(next: boolean) {
    if (mutation.current) return;
    setOpen(next);
    if (!next && failureToast.current !== undefined) toast.dismiss(failureToast.current);
  }

  return <div className="team-switch">
    <Dialog modal={false} open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button ref={trigger} variant="ghost" className="portal-active-team team-switch-trigger" aria-label={`${t.title}: ${teamName}`} disabled={disabled}>
          <span className="portal-team-mark" aria-hidden="true">{initials(teamName, locale)}</span>
          <span className="team-switch-name">{teamName}</span>
          <ChevronsUpDownIcon className="team-switch-chevron" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="team-switch-panel" onOpenAutoFocus={(event) => {
        event.preventDefault();
        heading.current?.focus();
      }} onCloseAutoFocus={(event) => {
        if (drawer() && !drawer()?.open) event.preventDefault();
      }} onInteractOutside={(event) => {
        if (event.target instanceof Element && event.target.closest('[data-sonner-toast]')) event.preventDefault();
      }} onEscapeKeyDown={(event) => {
        if (drawer()) {
          event.preventDefault();
          changeOpen(false);
        }
      }}>
        <header className="team-switch-header">
          <Button variant="ghost" className="team-switch-back portal-shell-icon" aria-label={t.back} disabled={pending !== undefined} onClick={() => changeOpen(false)}>
            <ArrowLeftIcon aria-hidden="true" />
          </Button>
          <DialogTitle ref={heading} tabIndex={-1}>{t.title}</DialogTitle>
          <Button variant="ghost" className="portal-shell-icon" disabled={pending !== undefined} aria-label={t.close} onClick={() => {
            const parent = drawer();
            if (parent) parent.close();
            else changeOpen(false);
          }}><XIcon aria-hidden="true" /></Button>
        </header>
        <div className="team-switch-body">
          <h3>{t.choose}</h3>
          <DialogDescription>{t.help}</DialogDescription>
          <ul className="team-switch-list" aria-busy={pending !== undefined}>
            {choices.map((team) => {
              const active = team.id === currentId;
              return <li key={team.id ?? 'instance'}>
                <Button variant="ghost" className="team-switch-option" aria-disabled={active || pending !== undefined || disabled || undefined}
                  aria-current={active ? 'true' : undefined} onClick={() => void choose(team.id)}>
                  <span className="portal-team-mark" aria-hidden="true">{initials(team.name, locale)}</span>
                  <span className="team-switch-label">
                    <strong>{team.name}</strong>
                    {(team.read_only || active) && <small>{active ? t.active : t.readOnly}</small>}
                  </span>
                  {active && <CheckIcon className="team-switch-status" aria-hidden="true" />}
                  {team.id === pending && <Loader2Icon className="team-switch-status motion-safe:animate-spin" aria-hidden="true" />}
                </Button>
              </li>;
            })}
          </ul>
        </div>
        {open && mobile && <Toaster id={toasterId} position="bottom-left" closeButton />}
      </DialogContent>
    </Dialog>
  </div>;
}

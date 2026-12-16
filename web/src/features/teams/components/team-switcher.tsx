import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import { ArrowLeftIcon, CheckIcon, ChevronsUpDownIcon, GlobeIcon, Loader2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Dialog, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { Identity, IdentityPatch } from '@/features/auth';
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
  updateIdentity: (patch: IdentityPatch) => void;
  expireSession: () => void;
}) {
  const t = teamSwitcherCopy[locale];
  const mobile = usePortalMobile();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<number | null>();
  const toasterId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreDrawerFocus = useRef(false);
  const failureToast = useRef<string | number>(undefined);
  const drawer = () => trigger.current?.closest('dialog');
  const mutation = useRef<AbortController>(null);
  useEffect(() => {
    const parent = trigger.current?.closest('dialog');
    function closeDrawerView() {
      restoreDrawerFocus.current = false;
      setOpen(false);
      if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
    }
    parent?.addEventListener('close', closeDrawerView);
    return () => {
      parent?.removeEventListener('close', closeDrawerView);
      mutation.current?.abort();
    };
  }, []);

  useLayoutEffect(() => {
    if (open || !restoreDrawerFocus.current) return;
    restoreDrawerFocus.current = false;
    if (trigger.current?.closest('dialog')?.open) trigger.current.focus({ preventScroll: true });
  }, [open]);

  async function choose(teamId: number | null) {
    if (disabled || mutation.current || teamId === (identity.active_team_id ?? null)) return;
    const controller = new AbortController();
    mutation.current = controller;
    setPending(teamId);
    if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
    try {
      const selected = await selectActiveTeam(teamId, identity.id, controller.signal);
      if (controller.signal.aborted) return;
      updateIdentity({ active_team_id: selected.active_team_id, active_team_name: selected.active_team_name,
        active_team_read_only: selected.active_team_read_only, navigation: selected.navigation });
      drawer()?.close();
      setOpen(false);
      toast.success(t.changed, { description: selected.active_team_name ?? t.instance });
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401 || status === 409) expireSession();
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

  const currentId = identity.active_team_id ?? null;
  const instanceActive = Boolean(identity.can_use_instance && currentId == null);
  const teamName = instanceActive ? t.instance : identity.active_team_name?.trim() || t.none;

  const teams = identity.teams ?? [];
  const canSwitch = (identity.can_use_instance && !instanceActive) || teams.some(({ id }) => id !== currentId);

  function mark(name: string, instance: boolean) {
    return <span className="portal-team-mark" data-instance={instance || undefined} aria-hidden="true">
      {instance ? <GlobeIcon /> : initials(name, locale)}
    </span>;
  }

  if (!canSwitch) return <div className="portal-active-team" role="group" aria-label={`${t.active}: ${teamName}`} title={teamName}>
    {mark(teamName, instanceActive)}
    <span className="portal-nav-name">{teamName}</span>
  </div>;

  function changeOpen(next: boolean) {
    if (mutation.current) return;
    if (!next && drawer()?.open) restoreDrawerFocus.current = true;
    setOpen(next);
    if (!next && failureToast.current !== undefined) toast.dismiss(failureToast.current);
  }

  function renderChoice(id: number | null, name: string, description?: string) {
    const active = id === currentId;
    const waiting = id === pending;
    const detail = waiting ? t.switching : description;
    return <li key={id ?? 'instance'}>
      <Button variant="ghost" className="team-switch-option" aria-disabled={active || pending !== undefined || disabled || undefined}
        aria-current={active ? 'true' : undefined} onClick={() => void choose(id)} data-pending={waiting || undefined}>
        {mark(name, id === null)}
        <span className="team-switch-label" data-detail={Boolean(detail) || undefined}>
          <strong title={name}>{name}</strong>
          {detail && <small>{detail}</small>}
        </span>
        <span className="team-switch-status" aria-hidden="true">
          {active ? <CheckIcon /> : waiting ? <Loader2Icon className="motion-safe:animate-spin" /> : null}
        </span>
      </Button>
    </li>;
  }

  const switchButton = <Button ref={trigger} variant="ghost" className="portal-active-team team-switch-trigger"
    aria-label={`${t.title}: ${teamName}`} disabled={disabled}>
    {mark(teamName, instanceActive)}
    <span className="team-switch-name">{teamName}</span>
    <ChevronsUpDownIcon className="team-switch-chevron" aria-hidden="true" />
  </Button>;

  return <div className="team-switch">
    <Dialog modal={false} open={open} onOpenChange={changeOpen}>
      {mobile ? <DialogTrigger asChild>{switchButton}</DialogTrigger> :
        <TooltipProvider><Tooltip>
          <TooltipTrigger asChild><DialogTrigger asChild>{switchButton}</DialogTrigger></TooltipTrigger>
          {!open && <TooltipContent side="right">{teamName}</TooltipContent>}
        </Tooltip></TooltipProvider>}
      <DialogContent className="team-switch-panel" inert={!open} aria-hidden={!open || undefined} onOpenAutoFocus={(event) => {
        event.preventDefault();
        heading.current?.focus({ preventScroll: true });
      }} onCloseAutoFocus={(event) => {
        if (drawer()) event.preventDefault();
      }} onInteractOutside={(event) => {
        if (event.target instanceof Element && event.target.closest('[data-sonner-toast]')) event.preventDefault();
      }} onEscapeKeyDown={(event) => {
        if (drawer()) {
          event.preventDefault();
          changeOpen(false);
        }
      }}>
        <header className="team-switch-header">
          <Button variant="ghost" className="team-switch-back portal-shell-icon" aria-label={t.back}
            disabled={pending !== undefined} onClick={() => changeOpen(false)}>
            <ArrowLeftIcon aria-hidden="true" />
          </Button>
          <DialogTitle ref={heading} tabIndex={-1}>{t.workspace}</DialogTitle>
        </header>
        <DialogDescription className="sr-only">{t.help}</DialogDescription>
        <div className="team-switch-body" aria-busy={pending !== undefined}>
          {identity.can_use_instance && <ul className="team-switch-list">{renderChoice(null, t.instance, t.instanceHelp)}</ul>}
          {teams.length > 0 && <>
            <p className="team-switch-group" id={toasterId + '-teams'}>{t.teams}</p>
            <ul className="team-switch-list" aria-labelledby={toasterId + '-teams'}>
              {teams.map((team) => renderChoice(team.id, team.name, team.read_only ? t.readOnly : undefined))}
            </ul>
          </>}
        </div>
        <p className="sr-only" role="status">{pending !== undefined ? t.switching : ''}</p>
        {open && mobile && <Toaster id={toasterId} position="bottom-left" closeButton />}
      </DialogContent>
    </Dialog>
  </div>;
}

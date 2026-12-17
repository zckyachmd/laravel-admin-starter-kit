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
import { SheetTitle } from '@/components/ui/sheet';
import type { MobileTeamPicker } from '@/layouts/portal-layout';
import { selectActiveTeam } from '../api/team-session-api';
import './team-switcher.css';

function initials(name: string, locale: Locale) {
  return name.trim().split(/\s+/, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase(locale);
}

export function TeamSwitcher({ identity, locale, disabled, updateIdentity, expireSession, mobile }: {
  identity: Identity;
  locale: Locale;
  disabled: boolean;
  updateIdentity: (patch: IdentityPatch) => void;
  expireSession: () => void;
  mobile?: MobileTeamPicker;
}) {
  const t = teamSwitcherCopy[locale];
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<number | null>();
  const toasterId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pickerActive = mobile?.active === true;
  const pickerWasActive = useRef(false);
  const failureToast = useRef<string | number>(undefined);
  const mutation = useRef<AbortController>(null);
  useEffect(() => () => {
    mutation.current?.abort();
    if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
  }, []);

  useLayoutEffect(() => {
    if (pickerActive) heading.current?.focus({ preventScroll: true });
    else if (pickerWasActive.current) {
      if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
      trigger.current?.focus({ preventScroll: true });
    }
    pickerWasActive.current = pickerActive;
  }, [pickerActive]);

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
      if (mobile) mobile.finish();
      else setOpen(false);
      toast.success(t.changed, { description: selected.active_team_name ?? t.instance });
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = cause instanceof ApiHttpError ? cause.status : undefined;
      if (status === 401 || status === 409) expireSession();
      else {
        const retryable = status !== 403 && status !== 404;
        failureToast.current = toast.error(t.failed, {
          description: retryable ? t.unchanged : t.unavailable,
          toasterId: mobile ? toasterId : undefined,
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
    aria-label={`${t.title}: ${teamName}`} disabled={disabled || pending !== undefined} onClick={mobile?.show}>
    {mark(teamName, instanceActive)}
    <span className="team-switch-name">{teamName}</span>
    <ChevronsUpDownIcon className="team-switch-chevron" aria-hidden="true" />
  </Button>;

  const options = <>
    <div className="team-switch-body" aria-busy={pending !== undefined}>
      {identity.can_use_instance && <ul className="team-switch-list">{renderChoice(null, t.instance, t.instanceHelp)}</ul>}
      {teams.length > 0 && <>
        {identity.can_use_instance && <p className="team-switch-group" id={toasterId + '-teams'}>{t.teams}</p>}
        <ul className="team-switch-list" aria-labelledby={identity.can_use_instance ? toasterId + '-teams' : undefined}>
          {teams.map((team) => renderChoice(team.id, team.name, team.read_only ? t.readOnly : undefined))}
        </ul>
      </>}
    </div>
    <p className="sr-only" role="status">{pending !== undefined ? t.switching : ''}</p>
  </>;

  if (mobile) return pickerActive ? <div className="team-switch-pane">
    <header className="team-switch-header">
      <Button variant="ghost" className="team-switch-back portal-shell-icon" aria-label={t.back}
        disabled={pending !== undefined} onClick={mobile.back}><ArrowLeftIcon aria-hidden="true" /></Button>
      <SheetTitle ref={heading} tabIndex={-1}>{t.choose}</SheetTitle>
    </header>
    {options}
    <Toaster id={toasterId} position="bottom-left" closeButton />
  </div> : switchButton;

  return <div className="team-switch">
    <Dialog modal={false} open={open} onOpenChange={changeOpen}>
      <TooltipProvider><Tooltip>
        <TooltipTrigger asChild><DialogTrigger asChild>{switchButton}</DialogTrigger></TooltipTrigger>
        {!open && <TooltipContent side="right">{teamName}</TooltipContent>}
      </Tooltip></TooltipProvider>
      <DialogContent className="team-switch-panel" inert={!open} aria-hidden={!open || undefined}
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus({ preventScroll: true }); }}
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest('[data-sonner-toast]')) event.preventDefault();
        }}>
        <header className="team-switch-header">
          <DialogTitle ref={heading} tabIndex={-1}>{t.choose}</DialogTitle>
        </header>
        <DialogDescription className="sr-only">{t.help}</DialogDescription>
        {options}
      </DialogContent>
    </Dialog>
  </div>;
}

import { XIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { usePortalMobile } from './use-portal-mobile';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
export function PortalPopover({ label, icon, open, toggle, close, side = 'below', active = false, mobileSheet = false, closeLabel, descriptionId, panelClassName, desktopHeader = false, triggerClassName, triggerRef, triggerVariant = 'ghost', disabled, children }: {
  label: string; icon: ReactNode; open: boolean;
  toggle: () => void; close: () => void;
  side?: 'below' | 'right'; active?: boolean; mobileSheet?: boolean; closeLabel?: string; descriptionId?: string; panelClassName?: string; desktopHeader?: boolean;
  triggerClassName?: string; triggerRef?: RefObject<HTMLButtonElement | null>; triggerVariant?: 'ghost' | 'secondary'; disabled?: boolean;
  children: (afterAction: () => void) => ReactNode;
}) {
  const id = useId();
  const showSheet = usePortalMobile() && mobileSheet;
  const root = useRef<HTMLDivElement>(null);
  const defaultTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? defaultTrigger;
  const panel = useRef<HTMLDivElement>(null);
  const options = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []);

  useEffect(() => {
    if (!open || showSheet) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [close, open, showSheet]);

  useLayoutEffect(() => {
    if (!open || side !== 'right') return;
    const anchor = trigger.current;
    const menu = panel.current;
    if (!anchor || !menu) return;

    function place() {
      if (!anchor || !menu) return;
      const rect = anchor.getBoundingClientRect();
      const top = Math.min(rect.top, window.innerHeight - menu.offsetHeight - 8);
      menu.style.top = `${Math.max(8, top)}px`;
      menu.style.left = `${rect.right + 8}px`;
    }

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, side, trigger]);

  function restoreFocus() {
    trigger.current?.focus();
    close();
  }

  if (showSheet) return <Dialog open={open} onOpenChange={(next) => next ? toggle() : close()}>
    <DialogTrigger asChild><Button variant={triggerVariant} disabled={disabled} ref={trigger} className={triggerClassName ?? "portal-shell-icon"} aria-label={label} aria-describedby={descriptionId}>{icon}</Button></DialogTrigger>
    <DialogContent className={panelClassName ? `portal-action-sheet ${panelClassName}` : "portal-action-sheet"} placement="sheet">
      <DialogHeader title={label} closeLabel={closeLabel ?? label} />
      <DialogDescription className="sr-only">{label}</DialogDescription>
      <div className="portal-action-sheet-body px-(--dialog-gutter) pt-0 pb-(--dialog-gutter)">{children(close)}</div>
    </DialogContent>
  </Dialog>;
  const button = <Button variant={triggerVariant} ref={trigger} disabled={disabled}
    className={triggerClassName ?? (side === 'right' ? 'portal-nav-item portal-nav-rail-group' : 'portal-shell-icon')} aria-label={label} aria-describedby={descriptionId}
    aria-expanded={open} aria-controls={id} data-active={active || undefined} onClick={toggle}>
    {icon}
  </Button>;

  return (
    <div className="portal-popover" data-side={side} ref={root}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget) close(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          event.preventDefault();
          restoreFocus();
        }
        if (disabled || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        if (open && options().length === 0) return;
        event.preventDefault();
        const key = event.key;
        const focus = () => {
          const items = options();
          const current = items.indexOf(document.activeElement as HTMLElement);
          const next = key === 'Home' || (key === 'ArrowDown' && current === -1) ? 0
            : key === 'End' || (key === 'ArrowUp' && current === -1) ? items.length - 1
            : (current + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        };
        if (open) focus();
        else { toggle(); requestAnimationFrame(focus); }
      }}>
      {side === 'right' ? <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        {!open && <TooltipContent side="right">{label}</TooltipContent>}
      </Tooltip> : button}
      <div id={id} ref={panel} hidden={!open} className={panelClassName ? `portal-popover-content ${panelClassName}` : "portal-popover-content"} role="group" aria-label={label}>
        {desktopHeader && <div className="portal-popover-header">
          <strong>{label}</strong>
          <button type="button" className="ui-dialog-icon" aria-label={closeLabel ?? label} onClick={restoreFocus}>
            <XIcon aria-hidden="true" />
          </button>
        </div>}
        {children(restoreFocus)}
      </div>
    </div>
  );
}

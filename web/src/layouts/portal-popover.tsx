import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

export function PortalPopover({ label, icon, open, toggle, close, side = 'below', active = false, children }: {
  label: string; icon: ReactNode; open: boolean;
  toggle: () => void; close: () => void;
  side?: 'below' | 'right'; active?: boolean;
  children: (afterAction: () => void) => ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const options = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [close, open]);

  function restoreFocus() {
    trigger.current?.focus();
    close();
  }

  return (
    <div className="portal-popover" data-side={side} ref={root}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget) close(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          event.preventDefault();
          restoreFocus();
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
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
      <Button variant="ghost" ref={trigger} className="portal-shell-icon" aria-label={label} data-tooltip={!open && side === 'right' ? label : undefined}
        aria-expanded={open} aria-controls={id} data-active={active || undefined} onClick={toggle}>
        {icon}
      </Button>
      <div id={id} ref={panel} hidden={!open} className="portal-popover-content" role="group" aria-label={label}>
        {children(restoreFocus)}
      </div>
    </div>
  );
}

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MenuPoint } from './data-table';
import './action-menu.css';

export type MenuAction = { id: string; label: string; icon?: ReactNode; destructive?: boolean; separator?: boolean; select: () => void };

export function ActionMenu({ id, anchor, point, label, items, close, footer, className }: {
  id: string; anchor: HTMLElement; point?: MenuPoint; label: string; items: readonly MenuAction[];
  className?: string; footer?: ReactNode; close: (restoreFocus: boolean) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => { closeRef.current = close; }, [close]);

  useLayoutEffect(() => {
    const panel = menu.current;
    if (!panel) return;
    function position() {
      const box = anchor.getBoundingClientRect();
      const { width, height } = panel!.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth);
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const below = point?.y ?? box.bottom + 6;
      const above = point?.y ?? box.top - 6;
      const y = below + height <= bottom ? below : above - height;
      panel!.style.top = Math.max(top + 8, Math.min(y, bottom - height - 8)) + 'px';
      panel!.style.left = Math.max(left + 8, Math.min(point?.x ?? box.right - width, right - width - 8)) + 'px';
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !panel!.contains(event.target) && !anchor.contains(event.target)) closeRef.current(false);
    }
    function closeOnScroll(event: Event) {
      if (event.target instanceof Node && !panel!.contains(event.target)) closeRef.current(false);
    }
    position();
    const panelResize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    panelResize?.observe(panel);
    panel.querySelector('button')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', closeOnScroll, true);
    window.visualViewport?.addEventListener('resize', position);
    return () => {
      panelResize?.disconnect();
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', closeOnScroll, true);
      window.visualViewport?.removeEventListener('resize', position);
    };
  }, [anchor, point]);

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  // A destructive section starts once, whether requested explicitly or inferred from its first action.
  const separator = items.findIndex((item, index) => index > 0 && (item.destructive || item.separator));

  return createPortal(<div ref={menu} className={className ? 'ui-action-menu ' + className : 'ui-action-menu'} role="menu" aria-label={label} id={id} onKeyDown={onKey}>
    {items.map((item, index) => <div role="none" key={item.id}>
      {index === separator && <div role="separator" />}
      <button role="menuitem" type="button" tabIndex={-1} data-destructive={item.destructive || undefined}
        onClick={() => { close(false); item.select(); }}>{item.icon}{item.label}</button>
    </div>)}
    {footer && <div role="none" className="ui-action-menu-footer">{footer}</div>}
  </div>, document.body);
}

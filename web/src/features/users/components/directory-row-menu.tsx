import { useEffect, useRef, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
const groupOrder = ['record', 'access', 'assistance', 'lifecycle'] as const;
type MenuGroup = typeof groupOrder[number];
export type MenuAction = { id: string; group: MenuGroup; label: string; icon?: ReactNode; destructive?: boolean; select: () => void };

const rowControls = 'a, button, input, textarea, select, [contenteditable], [role=button]';

export function DirectoryRowContext({ row, open, close, choose, chooseFromKeyboard, children }: {
  row: ReactElement; open: boolean; close: () => void; choose: (anchor: HTMLButtonElement) => void;
  chooseFromKeyboard: (anchor: HTMLButtonElement) => void; children: ReactNode;
}) {
  return <ContextMenu modal={false} onOpenChange={(next) => { if (!next && open) close(); }}>
    <ContextMenuTrigger asChild
      style={{ WebkitTouchCallout: 'default' }}
      onPointerDown={(event) => {
        // Kebab is the touch path; do not start Radix's context long-press timer.
        if (event.pointerType !== 'mouse') event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
        if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)
          || event.target.closest('a[href], input, textarea, select, [contenteditable]')) return;
        const anchor = event.currentTarget.querySelector<HTMLButtonElement>('[data-row-actions]');
        if (anchor) {
          event.preventDefault();
          chooseFromKeyboard(anchor);
        }
      }}
      onContextMenuCapture={(event) => {
        const selection = window.getSelection();
        const target = event.target;
        if (!(target instanceof Element) || !event.currentTarget.contains(target)
          || (target.closest(rowControls) && !target.closest('[data-row-actions]')) || (selection && !selection.isCollapsed)) {
          event.stopPropagation(); // Preserve the browser's native context menu.
          return;
        }
        const anchor = event.currentTarget.querySelector<HTMLButtonElement>('[data-row-actions]');
        if (anchor) choose(anchor);
      }}>
      {row}
    </ContextMenuTrigger>
    {open && children}
  </ContextMenu>;
}

export function DirectoryRowDropdown({ open, close, choose, button, children }: {
  open: boolean; close: () => void; choose: (anchor: HTMLButtonElement) => void; button: ReactElement; children: ReactNode;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  function changeOpen(next: boolean) {
    if (next && anchor.current) choose(anchor.current);
    else close();
  }
  return <DropdownMenu open={open} modal={false} onOpenChange={changeOpen}>
    <DropdownMenuTrigger asChild ref={anchor} onKeyDown={(event) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        changeOpen(true);
      }
    }}>{button}</DropdownMenuTrigger>
    {open && children}
  </DropdownMenu>;
}

export function DirectoryRowMenu({ kind, label, groupLabels, items, close, restore }: {
  kind: 'dropdown' | 'context'; label: string; groupLabels: Pick<Record<MenuGroup, string>, 'access' | 'assistance'>;
  items: readonly MenuAction[]; close: () => void; restore: () => void;
}) {
  const Content = kind === 'dropdown' ? DropdownMenuContent : ContextMenuContent;
  const Item = kind === 'dropdown' ? DropdownMenuItem : ContextMenuItem;
  const Separator = kind === 'dropdown' ? DropdownMenuSeparator : ContextMenuSeparator;
  const Group = kind === 'dropdown' ? DropdownMenuGroup : ContextMenuGroup;
  const Label = kind === 'dropdown' ? DropdownMenuLabel : ContextMenuLabel;
  const groups = groupOrder.map((id) => ({ id, actions: items.filter((item) => item.group === id) }))
    .filter(({ actions }) => actions.length > 0);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const menu = content.current;
      if (menu && document.activeElement === menu) {
        menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const common: ComponentProps<typeof ContextMenuContent> = {
    ref: content,
    'aria-label': label,
    className: 'users-row-options',
    onCloseAutoFocus: (event) => event.preventDefault(),
    onEscapeKeyDown: () => requestAnimationFrame(restore),
    onKeyDown: (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        close();
        requestAnimationFrame(restore);
      }
    },
  };
  return <Content {...common} {...(kind === 'dropdown' ? { align: 'end' as const, sideOffset: 6, loop: true } : { sideOffset: 0, sticky: 'always' as const })}>
    <Label aria-hidden="true" className="users-row-options-title" title={label}>{label}</Label>
    {groups.map(({ id, actions }, index) => {
      const heading = id === 'access' || id === 'assistance' ? groupLabels[id] : undefined;
      return <div role="none" key={id}>
        {index > 0 && <Separator />}
        <Group aria-label={heading}>
          {heading && <Label aria-hidden="true" className="users-row-options-section">{heading}</Label>}
          {actions.map((action) => <Item key={action.id} data-destructive={action.destructive || undefined}
            onSelect={() => { close(); action.select(); }}>
            {action.icon}<span>{action.label}</span>
          </Item>)}
        </Group>
      </div>;
    })}
  </Content>;
}

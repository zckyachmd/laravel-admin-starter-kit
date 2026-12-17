import * as Context from '@radix-ui/react-context-menu';
import type { ComponentProps } from 'react';

export const ContextMenu = Context.Root;
export const ContextMenuTrigger = Context.Trigger;
export const ContextMenuItem = Context.Item;
export const ContextMenuGroup = Context.Group;
export const ContextMenuLabel = Context.Label;
export const ContextMenuSeparator = Context.Separator;

export function ContextMenuContent(props: ComponentProps<typeof Context.Content>) {
  return <Context.Portal><Context.Content collisionPadding={8} loop {...props} /></Context.Portal>;
}

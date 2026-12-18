import type { ComponentProps } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import './select.css';

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;
export const SelectGroup = SelectPrimitive.Group;

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return <SelectPrimitive.Trigger data-slot="select-trigger" className={cn('ui-input ui-select-trigger', className)} {...props}>
    {children}
    <SelectPrimitive.Icon asChild><ChevronDownIcon size={16} aria-hidden="true" /></SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>;
}

type SelectContentProps = ComponentProps<typeof SelectPrimitive.Content> & { layer?: 'above-dialog' };

export function SelectContent({ className, children, position = 'popper', sideOffset = 5, layer, ...props }: SelectContentProps) {
  return <SelectPrimitive.Portal>
    <SelectPrimitive.Content data-slot="select-content" data-select-layer={layer} position={position} sideOffset={sideOffset}
      className={cn('ui-select-content', className)} {...props}>
      <SelectPrimitive.ScrollUpButton className="ui-select-scroll"><ChevronUpIcon size={16} /></SelectPrimitive.ScrollUpButton>
      <SelectPrimitive.Viewport className="ui-select-viewport">{children}</SelectPrimitive.Viewport>
      <SelectPrimitive.ScrollDownButton className="ui-select-scroll"><ChevronDownIcon size={16} /></SelectPrimitive.ScrollDownButton>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>;
}

export function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return <SelectPrimitive.Item data-slot="select-item" className={cn('ui-select-item', className)} {...props}>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator><CheckIcon size={16} aria-hidden="true" /></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>;
}

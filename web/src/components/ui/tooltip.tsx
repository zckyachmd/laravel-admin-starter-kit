import type { ComponentProps } from 'react';
import * as Primitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

export const TooltipProvider = Primitive.Provider;
export const Tooltip = Primitive.Root;
export const TooltipTrigger = Primitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, surface = 'inverse', ...props }: ComponentProps<typeof Primitive.Content> & {
  surface?: 'inverse' | 'panel';
}) {
  return <Primitive.Portal>
    <Primitive.Content data-slot="tooltip-content" sideOffset={sideOffset}
      className={cn('z-[110] w-fit max-w-[var(--radix-tooltip-content-available-width)] rounded-md px-2.5 py-1.5 text-xs shadow-md',
        surface === 'panel' ? 'border border-[var(--control)] bg-[var(--panel)] text-[var(--text)]' : 'bg-[var(--text)] text-[var(--canvas)]', className)}
      {...props}>
      {children}
      <Primitive.Arrow className={surface === 'panel' ? 'fill-[var(--control)]' : 'fill-[var(--text)]'} />
    </Primitive.Content>
  </Primitive.Portal>;
}

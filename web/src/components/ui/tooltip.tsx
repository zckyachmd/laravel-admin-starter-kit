import type { ComponentProps } from 'react';
import * as Primitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

export const TooltipProvider = Primitive.Provider;
export const Tooltip = Primitive.Root;
export const TooltipTrigger = Primitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Portal>
    <Primitive.Content data-slot="tooltip-content" sideOffset={sideOffset}
      className={cn('z-[110] w-fit max-w-[var(--radix-tooltip-content-available-width)] rounded-md bg-[var(--text)] px-2.5 py-1.5 text-xs text-[var(--canvas)] shadow-md', className)}
      {...props}>
      {children}
      <Primitive.Arrow className="fill-[var(--text)]" />
    </Primitive.Content>
  </Primitive.Portal>;
}

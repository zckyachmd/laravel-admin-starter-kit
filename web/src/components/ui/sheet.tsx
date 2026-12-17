import type { ComponentProps } from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import './sheet.css';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetTitle = SheetPrimitive.Title;

export function SheetContent({ className, side = 'right', ...props }: ComponentProps<typeof SheetPrimitive.Content> & { side?: 'left' | 'right' }) {
  return <SheetPrimitive.Portal>
    <SheetPrimitive.Overlay data-slot="sheet-overlay" />
    <SheetPrimitive.Content data-slot="sheet-content" data-overlay-open="" data-side={side}
      className={cn('ui-sheet-content', className)} {...props} />
  </SheetPrimitive.Portal>;
}

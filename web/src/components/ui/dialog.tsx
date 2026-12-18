import type { ComponentProps, ReactNode } from 'react';
import * as Primitive from '@radix-ui/react-dialog';
import { XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import './dialog.css';

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;
export const DialogDescription = Primitive.Description;
export const DialogTitle = Primitive.Title;

type DialogContentProps = ComponentProps<typeof Primitive.Content> & {
  placement?: 'center' | 'responsive' | 'sheet';
  layer?: 'above-drawer';
  size?: 'compact' | 'proof' | 'task';
};

export function DialogContent({ placement = 'center', layer, size, className, ...props }: DialogContentProps) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="ui-dialog-overlay" data-dialog-layer={layer} />
      <Primitive.Content data-slot="dialog-content" data-overlay-open="" data-placement={placement} data-dialog-layer={layer} data-dialog-size={size}
        className={cn('ui-dialog-content', className)} {...props} />
    </Primitive.Portal>
  );
}

export function DialogHeader({ title, closeLabel }: { title: ReactNode; closeLabel: string }) {
  return (
    <header className="ui-dialog-header" data-slot="dialog-header">
      <Primitive.Title className="ui-dialog-title">{title}</Primitive.Title>
      <DialogClose type="button" className="ui-dialog-icon" aria-label={closeLabel} data-slot="dialog-close">
        <XIcon aria-hidden="true" />
      </DialogClose>
    </header>
  );
}

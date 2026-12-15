import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function InputGroup({ className, ...props }: ComponentProps<'div'>) {
  return <div role="group" data-slot="input-group" className={cn('portal-input-group', className)} {...props} />;
}

export function InputGroupInput({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input-group-control" className={cn('portal-input', className)} {...props} />;
}

export function InputGroupButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button data-slot="input-group-button" variant="ghost" className={cn('portal-input-group-action', className)} {...props} />;
}

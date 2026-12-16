import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import './alert.css';

// shadcn/ui Alert registry primitives, styled with the Portal's semantic tokens.
const alertVariants = cva('ui-alert group/alert relative w-full', {
  variants: {
    variant: {
      default: 'ui-alert--default',
      destructive: 'ui-alert--destructive',
      success: 'ui-alert--success',
      warning: 'ui-alert--warning',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Alert({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-title" className={cn('ui-alert-title', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('ui-alert-description', className)} {...props} />;
}

export function AlertAction({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-action" className={cn('ui-alert-action', className)} {...props} />;
}

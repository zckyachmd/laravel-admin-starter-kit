import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// shadcn/ui Alert registry primitives, styled with the Portal's semantic tokens.
const alertVariants = cva('portal-alert group/alert relative w-full', {
  variants: {
    variant: {
      default: 'portal-alert--default',
      destructive: 'portal-alert--destructive',
      success: 'portal-alert--success',
      warning: 'portal-alert--warning',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Alert({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-title" className={cn('portal-alert-title', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('portal-alert-description', className)} {...props} />;
}

export function AlertAction({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-action" className={cn('portal-alert-action', className)} {...props} />;
}

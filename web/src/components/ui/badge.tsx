import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-[var(--primary)] text-[var(--primary-foreground)]',
        secondary: 'bg-[var(--canvas)] text-[var(--text)]',
        destructive: 'bg-[var(--destructive)] text-white',
        outline: 'border-[var(--line)] text-[var(--text)]',
        ghost: 'text-[var(--text)]',
        link: 'text-[var(--primary)] underline-offset-4 [&:is(a,button):hover]:underline',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Badge({ className, variant = 'default', asChild = false, ...props }: ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'span';
  return <Component data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

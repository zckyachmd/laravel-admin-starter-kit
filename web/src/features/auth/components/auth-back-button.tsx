import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ComponentProps } from 'react';

export function AuthBackButton({ className, children, ...props }: Omit<ComponentProps<typeof Button>, 'variant' | 'type'>) {
  return (
    <Button type="button" variant="ghost" className={cn('portal-auth-back', className)} {...props}>
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5m6-6-6 6 6 6" />
      </svg>
      <span>{children}</span>
    </Button>
  );
}

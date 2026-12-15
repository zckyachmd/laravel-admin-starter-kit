import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type SwitchProps = Omit<ComponentProps<'input'>, 'type' | 'role'>;

export function Switch({ className, ...props }: SwitchProps) {
  return <input {...props} type="checkbox" role="switch" className={cn(
    'relative h-6 w-11 shrink-0 appearance-none rounded-full border border-[var(--control)] bg-[var(--canvas)]',
    'before:absolute before:top-[3px] before:left-[3px] before:size-4 before:rounded-full before:bg-[var(--control)]',
    'checked:border-[var(--primary)] checked:bg-[var(--primary)] checked:before:translate-x-5 checked:before:bg-[var(--primary-foreground)]',
    'motion-safe:before:transition-transform disabled:cursor-not-allowed disabled:opacity-60',
    className,
  )} />;
}

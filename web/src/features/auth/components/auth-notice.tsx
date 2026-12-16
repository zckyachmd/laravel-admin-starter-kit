import { Alert, AlertDescription } from '@/components/ui/alert';
import type { ComponentProps, ReactNode } from 'react';

type Tone = Exclude<ComponentProps<typeof Alert>['variant'], null | undefined>;

export function AuthNotice({ tone = 'default', id, children }: { tone?: Tone; id?: string; children: ReactNode }) {
  return (
    <Alert id={id} dismissible={!id} role={tone === 'destructive' ? 'alert' : 'status'} variant={tone}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        {tone === 'success' ? <path d="m8.5 12 2.4 2.4 4.6-4.6" /> : <path d="M12 8v4m0 4h.01" />}
      </svg>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

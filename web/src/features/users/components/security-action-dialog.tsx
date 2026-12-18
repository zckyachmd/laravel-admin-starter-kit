import { ChevronRightIcon } from 'lucide-react';
import { useId, useRef, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import type { Locale } from '@/locales';
import './security-action-dialog.css';

const copy = {
  en: { impact: 'What happens', reason: 'Reason (optional)', placeholder: 'Add context for this action', cancel: 'Cancel', close: 'Close' },
  id: { impact: 'Dampaknya', reason: 'Alasan (opsional)', placeholder: 'Tambahkan konteks tindakan', cancel: 'Batal', close: 'Tutup' },
};

export function SecurityRowAction({ children, ...props }: Omit<ComponentProps<typeof Button>, 'className' | 'variant'>) {
  return <Button {...props} type="button" variant="ghost" className="security-row-action" aria-haspopup="dialog">
    <span className="security-row-action-label">{children}<ChevronRightIcon aria-hidden="true" size={14} /></span>
  </Button>;
}

export function SecurityActionDialog({ locale, title, target, pending, close, restoreFocus, children, size = 'compact' }: {
  locale: Locale; title: string; target: string; pending: boolean; close: () => void; restoreFocus: () => void; children: ReactNode; size?: 'compact' | 'proof';
}) {
  return <Dialog open onOpenChange={(open) => { if (!open && !pending) close(); }}>
    <DialogContent layer="above-drawer" className="users-dialog security-action-dialog" data-security-dialog-size={size}
      onPointerDownOutside={(event) => event.preventDefault()}
      onOpenAutoFocus={(event) => {
        const safeButton = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLButtonElement>('[data-security-cancel]');
        if (safeButton) { event.preventDefault(); safeButton.focus(); }
      }}
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader title={title} closeLabel={copy[locale].close} />
      <div className="users-dialog-body">
        <DialogDescription className="security-action-target">{target}</DialogDescription>
        {children}
      </div>
    </DialogContent>
  </Dialog>;
}

export function SecurityActionImpact({ locale, children, destructive }: { locale: Locale; children: ReactNode; destructive?: boolean }) {
  return <div className="security-action-impact" data-destructive={destructive || undefined}><strong>{copy[locale].impact}</strong><p>{children}</p></div>;
}

export function SecurityActionForm({ locale, impact, label, pending, error, close, submit }: {
  locale: Locale; impact: string; label: string; pending: boolean; error?: string; close: () => void; submit: (reason?: string) => void;
}) {
  const field = useId();
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    submit(reasonInput.current?.value.trim() || undefined);
  }
  return <form className="users-status-form" onSubmit={onSubmit}>
    <SecurityActionImpact locale={locale}>{impact}</SecurityActionImpact>
    <div className="security-action-reason">
      <label htmlFor={field}>{copy[locale].reason}</label>
      <textarea className="ui-input" id={field} ref={reasonInput} name="reason" rows={2} maxLength={500}
        placeholder={copy[locale].placeholder} disabled={pending} />
    </div>
    {error && <p role="alert" className="security-action-error">{error}</p>}
    <div className="users-dialog-actions">
      <Button data-security-cancel type="button" variant="secondary" disabled={pending} onClick={close}>{copy[locale].cancel}</Button>
      <Button type="submit" disabled={pending} aria-busy={pending || undefined}>{label}</Button>
    </div>
  </form>;
}

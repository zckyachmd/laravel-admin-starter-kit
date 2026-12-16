import { useSyncExternalStore, type CSSProperties } from 'react';
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function readPortalTheme() {
  const theme = document.documentElement.dataset.portalTheme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function watchPortalTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-portal-theme'] });
  return () => observer.disconnect();
}

export function Toaster({ style, ...props }: ToasterProps) {
  // Keep the shadcn/ui registry's presentation while using the existing Portal theme.
  const theme = useSyncExternalStore(watchPortalTheme, readPortalTheme, () => 'system' as const);
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      richColors
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 motion-safe:animate-spin" />,
      }}
      style={{
        '--normal-bg': 'var(--popover, var(--panel))',
        '--normal-text': 'var(--popover-foreground, var(--text))',
        '--normal-border': 'var(--border, var(--line))',
        '--border-radius': 'var(--radius, 0.625rem)',
        '--success-bg': 'var(--alert-success-surface)',
        '--success-text': 'var(--alert-success-text)',
        '--success-border': 'var(--alert-success-border)',
        '--warning-bg': 'var(--alert-warning-surface)',
        '--warning-text': 'var(--alert-warning-text)',
        '--warning-border': 'var(--alert-warning-border)',
        '--error-bg': 'var(--alert-danger-surface)',
        '--error-text': 'var(--alert-danger-text)',
        '--error-border': 'var(--alert-danger-border)',
        ...style,
      } as CSSProperties}
      {...props}
    />
  );
}

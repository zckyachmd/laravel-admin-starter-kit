import { useSyncExternalStore, type CSSProperties } from 'react';
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import './sonner.css';

function readPortalTheme() {
  const theme = document.documentElement.dataset.portalTheme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function watchVisibility(notify: () => void) {
  document.addEventListener('visibilitychange', notify);
  return () => document.removeEventListener('visibilitychange', notify);
}

function readVisibility() {
  return document.hidden;
}

function watchPortalTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-portal-theme'] });
  return () => observer.disconnect();
}

export function Toaster({ style, duration = 5000, closeButton = true, ...props }: ToasterProps) {
  // Keep the shadcn/ui registry's presentation while using the existing Portal theme.
  const theme = useSyncExternalStore(watchPortalTheme, readPortalTheme, () => 'system' as const);
  const hidden = useSyncExternalStore(watchVisibility, readVisibility, () => false);
  return (
    <Sonner
      theme={theme}
      duration={duration}
      closeButton={closeButton}
      className={`portal-toaster toaster group${hidden ? ' portal-toaster-paused' : ''}`}
      icons={{
        success: <CircleCheckIcon className="size-4 text-[var(--service-connected)]" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4 text-[var(--service-pending)]" />,
        error: <OctagonXIcon className="size-4 text-[var(--danger-action)]" />,
        loading: <Loader2Icon className="size-4 motion-safe:animate-spin" />,
      }}
      style={{
        '--normal-bg': 'var(--popover, var(--panel))',
        '--normal-text': 'var(--popover-foreground, var(--text))',
        '--normal-border': 'var(--border, var(--line))',
        '--portal-toast-duration': `${duration}ms`,
        '--width': '20rem',
        fontFamily: 'var(--font-app)',
        ...style,
      } as CSSProperties}
      {...props}
    />
  );
}

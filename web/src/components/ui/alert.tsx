import { Children, isValidElement, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { XIcon } from 'lucide-react';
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

type AlertProps = ComponentProps<'div'> & VariantProps<typeof alertVariants> & {
  /** Loading status and field-linked feedback are not dismissible notices. */
  dismissible?: boolean;
  /** Opt in only for noncritical success feedback. */
  autoDismiss?: boolean;
  /** Distinguish a new event with identical text without tracking render identity. */
  noticeKey?: string | number;
};

const successDuration = 12_000;
const focusable = 'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]';

const localeListeners = new Set<() => void>();
let localeObserver: MutationObserver | undefined;

function watchLanguage(listener: () => void) {
  localeListeners.add(listener);
  if (!localeObserver) {
    localeObserver = new MutationObserver(() => localeListeners.forEach((notify) => notify()));
    localeObserver.observe(document.documentElement, { attributeFilter: ['lang'] });
  }
  return () => {
    localeListeners.delete(listener);
    if (localeListeners.size === 0) {
      localeObserver?.disconnect();
      localeObserver = undefined;
    }
  };
}

function isIndonesian() {
  return document.documentElement.lang === 'id';
}

function messageText(children: ReactNode): string {
  return Children.toArray(children).map((child) => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    if (isValidElement<{ children?: ReactNode }>(child) && child.type !== AlertAction) return messageText(child.props.children);
    return '';
  }).join(' ');
}

function moveFocus(alert: HTMLDivElement, previous: HTMLElement | undefined) {
  const scope = alert.closest<HTMLElement>('form,dialog,[role="dialog"],[role="alertdialog"],main');
  const actions = [...alert.querySelectorAll<HTMLElement>('[data-slot="alert-action"]')]
    .flatMap((slot) => [...slot.querySelectorAll<HTMLElement>(focusable)]);
  const candidates = [actions[0], previous, ...scope?.querySelectorAll<HTMLElement>(focusable) ?? []];
  const target = candidates.find((node) => node && node.isConnected && node.getClientRects().length > 0
    && (!alert.contains(node) || actions.includes(node)) && (!scope || scope.contains(node)));
  if (target) target.focus({ preventScroll: true });
  else if (scope) {
    const old = scope.getAttribute('tabindex');
    scope.tabIndex = -1;
    scope.focus({ preventScroll: true });
    if (old === null) scope.removeAttribute('tabindex');
    else scope.setAttribute('tabindex', old);
  }
}

export function Alert({ className, variant, children, role = 'alert', dismissible = true, autoDismiss = false, noticeKey, ref, ...props }: AlertProps) {
  const parts = Children.toArray(children);
  const actions = parts.filter((child) => isValidElement(child) && child.type === AlertAction);
  const identity = JSON.stringify([variant, noticeKey, messageText(children)]);
  const [dismissed, setDismissed] = useState<string>();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | undefined>(undefined);
  const id = useSyncExternalStore(watchLanguage, isIndonesian, () => false);
  const isOpen = !dismissible || dismissed !== identity;
  const timed = dismissible && autoDismiss && variant === 'success' && !actions.length;

  // A different message replaces the previous dismissal, including A → B → A.
  if (dismissed !== undefined && dismissed !== identity) setDismissed(undefined);

  useEffect(() => {
    if (!timed || !isOpen || hovered || focused) return;
    const timer = setTimeout(() => setDismissed(identity), successDuration);
    return () => clearTimeout(timer);
  }, [timed, isOpen, hovered, focused, identity]);

  return <div {...props} ref={(node) => {
    container.current = node;
    if (typeof ref === 'function') return ref(node);
    if (ref) ref.current = node;
  }} data-slot="alert" role={isOpen ? role : undefined}
    hidden={!isOpen && actions.length === 0}
    data-dismissed={!isOpen || undefined} data-dismissible={dismissible || undefined}
    className={cn(alertVariants({ variant }), className)}
    onPointerEnter={(event) => { if (timed && event.pointerType !== 'touch') setHovered(true); props.onPointerEnter?.(event); }}
    onPointerLeave={(event) => { if (timed) setHovered(false); props.onPointerLeave?.(event); }}
    onFocus={(event) => {
      if (timed) setFocused(true);
      if (event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget)) previousFocus.current = event.relatedTarget;
      props.onFocus?.(event);
    }}
    onBlur={(event) => { if (timed && !event.currentTarget.contains(event.relatedTarget)) setFocused(false); props.onBlur?.(event); }}>
    {isOpen ? parts : actions}
    {dismissible && isOpen && <button type="button" className="ui-alert-close" data-slot="alert-close"
      aria-label={id ? 'Tutup pemberitahuan' : 'Dismiss alert'}
      onClick={() => {
        const alert = container.current;
        if (alert?.contains(document.activeElement)) moveFocus(alert, previousFocus.current);
        setHovered(false);
        setFocused(false);
        setDismissed(identity);
      }}>
      <span className="ui-alert-close-icon" aria-hidden="true"><XIcon size={16} /></span>
    </button>}
  </div>;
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

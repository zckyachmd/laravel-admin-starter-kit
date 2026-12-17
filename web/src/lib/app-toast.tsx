import { PortalLink } from '@/lib/portal-routing';
import { toast, type ExternalToast } from 'sonner';

type BodyAction = { to: string; run?: () => void; canActivate?: () => boolean } | { to?: never; run: () => void };
type AppToastOptions = Omit<ExternalToast, 'action'> & {
  persistent?: boolean;
} & ({ action?: ExternalToast['action']; bodyAction?: never } | { action?: never; bodyAction: BodyAction });

let toastSequence = 0;

export function showAppToast(title: string, { persistent, className, bodyAction, ...options }: AppToastOptions = {}) {
  const id = options.id ?? `app-toast:${++toastSequence}`;
  const activate = () => {
    bodyAction?.run?.();
    toast.dismiss(id);
  };
  const content = !bodyAction ? title : bodyAction.to !== undefined
    ? <PortalLink className="app-toast-body-action" to={bodyAction.to} onClick={(event) => {
      if (bodyAction.canActivate && !bodyAction.canActivate()) event.preventDefault();
      activate();
    }}>{title}</PortalLink>
    : <button type="button" className="app-toast-body-action" onClick={activate}>{title}</button>;
  return toast(content, {
    ...options,
    id,
    className: [className, persistent && 'app-toast-persistent'].filter(Boolean).join(' '),
    ...(persistent ? { duration: Infinity, closeButton: true } : {}),
  });
}

export const dismissAppToast = toast.dismiss;

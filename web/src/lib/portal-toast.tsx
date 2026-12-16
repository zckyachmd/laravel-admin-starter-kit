import { Link } from 'react-router';
import { toast, type ExternalToast } from 'sonner';

type BodyAction = { to: string; run?: () => void; canActivate?: () => boolean } | { to?: never; run: () => void };
type PortalToastOptions = Omit<ExternalToast, 'action'> & {
  persistent?: boolean;
} & ({ action?: ExternalToast['action']; bodyAction?: never } | { action?: never; bodyAction: BodyAction });

let toastSequence = 0;

export function showPortalToast(title: string, { persistent, className, bodyAction, ...options }: PortalToastOptions = {}) {
  const id = options.id ?? `portal-toast:${++toastSequence}`;
  const activate = () => {
    bodyAction?.run?.();
    toast.dismiss(id);
  };
  const content = !bodyAction ? title : bodyAction.to !== undefined
    ? <Link className="portal-toast-body-action" to={bodyAction.to} onClick={(event) => {
      if (bodyAction.canActivate && !bodyAction.canActivate()) event.preventDefault();
      activate();
    }}>{title}</Link>
    : <button type="button" className="portal-toast-body-action" onClick={activate}>{title}</button>;
  return toast(content, {
    ...options,
    id,
    className: [className, persistent && 'portal-toast-persistent'].filter(Boolean).join(' '),
    ...(persistent ? { duration: Infinity, closeButton: true } : {}),
  });
}

export const dismissPortalToast = toast.dismiss;

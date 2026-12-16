import { authCapabilities } from '@/lib/api/auth-capabilities';
import { createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Outlet, useLocation, useMatches, useNavigation, useNavigationType } from 'react-router';
import { useAuthLocale } from '@/locales/auth-language';
import type { Locale } from '@/locales';
import { startupCopy } from '@/locales/startup';
import { Toaster } from '@/components/ui/sonner';
import './route-chrome.css';

const toastPhoneViewport = '(max-width: 600px)';
function watchToastViewport(onChange: () => void) {
  const media = window.matchMedia(toastPhoneViewport);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
function readToastViewport() {
  return window.matchMedia(toastPhoneViewport).matches;
}

type WorkspaceTitle = { locationKey: string; title: string };
const WorkspaceTitleContext = createContext<Dispatch<SetStateAction<WorkspaceTitle | null>> | null>(null);
const WorkspacePendingContext = createContext<Dispatch<SetStateAction<boolean>> | null>(null);

export function WorkspaceRoutePending({ label, children }: { label: string; children?: ReactNode }) {
  const setPending = useContext(WorkspacePendingContext);
  useLayoutEffect(() => {
    setPending?.(true);
    return () => setPending?.(false);
  }, [setPending]);
  return <><span className="sr-only" data-workspace-route-pending role="status">{label}</span>{children}</>;
}

export function useWorkspaceTitle(title: string) {
  const setWorkspaceTitle = useContext(WorkspaceTitleContext);
  const { key: locationKey } = useLocation();

  useEffect(() => {
    if (!setWorkspaceTitle) return;
    const current = { locationKey, title };
    setWorkspaceTitle(current);
    return () => setWorkspaceTitle((previous) => previous === current ? null : previous);
  }, [locationKey, setWorkspaceTitle, title]);
}

export function RouteChrome() {
  const { pathname, search, key } = useLocation();
  const [workspacePending, setWorkspacePending] = useState(false);
  const [workspaceTitle, setWorkspaceTitle] = useState<WorkspaceTitle | null>(null);
  const [routeProgress, setRouteProgress] = useState({ pathname, changed: false });
  const navigationType = useNavigationType();
  // An automatic entry redirect belongs to the existing boot bar, not a new completion.
  if (routeProgress.pathname !== pathname) setRouteProgress({ pathname, changed: navigationType !== 'REPLACE' });
  const navigation = useNavigation();
  const locale = useAuthLocale(new URLSearchParams(search).get('lang'));
  const phone = useSyncExternalStore(watchToastViewport, readToastViewport, () => false);
  const route = useMatches().at(-1)?.handle as { title?: (locale: Locale) => string } | undefined;
  const pageTitle = workspaceTitle?.locationKey === key ? workspaceTitle.title
    : route?.title?.(locale) ?? startupCopy[locale].pageUnavailable;
  const title = pageTitle + ' - ' + authCapabilities().app_name;
  useEffect(() => { document.title = title; }, [title]);

  // Suspense can start after the router has committed the new location.
  const pending = (navigation.state !== 'idle' && navigation.location?.pathname !== pathname)
    || (routeProgress.changed && workspacePending);
  // Search-only changes (e.g. changing language) keep both the page and bar mounted.
  return <>
    <div aria-hidden="true" key={pathname}
      className="portal-route-progress" data-state={pending ? 'pending' : routeProgress.changed ? 'settled' : 'idle'} />
    <WorkspaceTitleContext value={setWorkspaceTitle}>
      <WorkspacePendingContext value={setWorkspacePending}><Outlet /></WorkspacePendingContext>
    </WorkspaceTitleContext>
    <Toaster position={phone ? 'bottom-center' : 'bottom-right'}
      toastOptions={{ closeButtonAriaLabel: locale === 'id' ? 'Tutup pesan' : 'Dismiss message' }}
      offset={{ right: 20, bottom: 54 }}
      mobileOffset={{
        bottom: 'calc(16px + var(--portal-safe-bottom))',
        left: 'calc(14px + var(--portal-safe-left))',
        right: 'calc(14px + var(--portal-safe-right))',
      }} />
  </>;
}

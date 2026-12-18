import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Outlet, useMatches, useRouter, useRouterState, type RouterHistory } from '@tanstack/react-router';
import { usePortalLocation } from '@/lib/portal-routing';
import { useAuthLocale } from '@/locales/auth-language';
import type { Locale } from '@/locales';
import { useDocumentPresentation } from '@/lib/document-presentation';
import { Toaster } from '@/components/ui/sonner';
import './route-chrome.css';

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    portal?: { title?: (locale: Locale) => string | undefined; progressGroup?: string };
  }
}

const toastPhoneViewport = '(max-width: 600px)';
function watchToastViewport(onChange: () => void) {
  const media = window.matchMedia(toastPhoneViewport);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
function readToastViewport() {
  return window.matchMedia(toastPhoneViewport).matches;
}

type WorkspacePresentation = { locationKey: string; title: string; locale: Locale };
const WorkspacePresentationContext = createContext<Dispatch<SetStateAction<WorkspacePresentation | null>> | null>(null);
const WorkspacePendingContext = createContext<Dispatch<SetStateAction<boolean>> | null>(null);

export function WorkspaceRoutePending({ label, children }: { label: string; children?: ReactNode }) {
  const setPending = useContext(WorkspacePendingContext);
  useLayoutEffect(() => {
    setPending?.(true);
    return () => setPending?.(false);
  }, [setPending]);
  return <><span className="sr-only" data-workspace-route-pending role="status">{label}</span>{children}</>;
}

export function useWorkspacePresentation(title: string, locale?: Locale) {
  const setWorkspacePresentation = useContext(WorkspacePresentationContext);
  const { key: locationKey } = usePortalLocation();

  useLayoutEffect(() => {
    if (!setWorkspacePresentation || !locale) return;
    const current = { locationKey, title, locale };
    setWorkspacePresentation(current);
    return () => setWorkspacePresentation((previous) => previous === current ? null : previous);
  }, [locationKey, setWorkspacePresentation, title, locale]);
}

export function RouteChrome() {
  const { search, key } = usePortalLocation();
  const [workspacePending, setWorkspacePending] = useState(false);
  const [workspacePresentation, setWorkspacePresentation] = useState<WorkspacePresentation | null>(null);
  const router = useRouter();
  // Routes within one visible surface (such as a list and its drawer) use local loading feedback.
  const progressKey = (pathname: string) => {
    const group = router.getMatchedRoutes(pathname)[0].findLast((route) => route.options.staticData?.portal?.progressGroup)
      ?.options.staticData?.portal?.progressGroup;
    return group ? 'group:' + group : pathname;
  };
  const surface = useRouterState({ select: (state) => progressKey(state.location.pathname) });
  const [routeProgress, setRouteProgress] = useState({ surface, changed: false });
  const action = useRef('REPLACE');
  const history: RouterHistory = router.history;
  useLayoutEffect(() => history.subscribe(({ action: change }) => { action.current = change.type; }), [history]);
  // An automatic entry redirect belongs to the existing boot bar, not a new completion.
  if (routeProgress.surface !== surface) setRouteProgress({ surface, changed: action.current !== 'REPLACE' });
  const pathPending = useRouterState({ select: (state) =>
    state.isLoading && state.location.pathname !== state.resolvedLocation?.pathname
      && (!state.resolvedLocation || progressKey(state.location.pathname) !== progressKey(state.resolvedLocation.pathname)),
  });
  const fallbackLocale = useAuthLocale(new URLSearchParams(search).get('lang'));
  const activeWorkspace = workspacePresentation?.locationKey === key ? workspacePresentation : undefined;
  const locale = activeWorkspace?.locale ?? fallbackLocale;
  const phone = useSyncExternalStore(watchToastViewport, readToastViewport, () => false);
  const title = useMatches({ select: (matches) => matches.at(-1)?.staticData.portal?.title });
  // Protected titles are supplied only by the Workspace once its locale is resolved.
  const pageTitle = activeWorkspace?.title ?? title?.(locale);
  useDocumentPresentation(pageTitle, locale);

  // Suspense can start after the router has committed the new location.
  const pending = pathPending || (routeProgress.changed && workspacePending);
  // Search-only changes (e.g. changing language) keep both the page and bar mounted.
  return <>
    <div aria-hidden="true" key={surface}
      className="portal-route-progress" data-state={pending ? 'pending' : routeProgress.changed ? 'settled' : 'idle'} />
    <WorkspacePresentationContext value={setWorkspacePresentation}>
      <WorkspacePendingContext value={setWorkspacePending}><Outlet /></WorkspacePendingContext>
    </WorkspacePresentationContext>
    <Toaster position={phone ? 'bottom-center' : 'bottom-right'}
      containerAriaLabel={locale === 'id' ? 'Pesan' : 'Messages'}
      toastOptions={{ closeButtonAriaLabel: locale === 'id' ? 'Tutup pesan' : 'Dismiss message' }}
      offset={{ right: 20, bottom: 54 }}
      mobileOffset={{
        bottom: 'calc(16px + var(--portal-safe-bottom))',
        left: 'calc(14px + var(--portal-safe-left))',
        right: 'calc(14px + var(--portal-safe-right))',
      }} />
  </>;
}

import { createBrowserHistory, useLinkProps, useLocation, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, type ComponentPropsWithRef } from 'react';

import { portalHistoryState, type PortalState } from './portal-url';
export { parsePortalSearch, stringifyPortalSearch } from './portal-url';

declare module '@tanstack/history' {
  interface HistoryState {
    portal?: PortalState | null;
  }
}

type PortalLocationPath = { pathname: string; search?: string; hash?: string };
type PortalTarget = string | PortalLocationPath;
type PortalNavigation = { replace?: boolean; state?: PortalState | null; viewTransition?: boolean };
type SearchUpdate = URLSearchParams | ((current: URLSearchParams) => URLSearchParams);

function portalHref(target: PortalTarget) {
  if (typeof target === 'string') return target;
  const { pathname, search, hash } = target;
  return pathname
    + (search ? (search.startsWith('?') ? search : '?' + search) : '')
    + (hash ? (hash.startsWith('#') ? hash : '#' + hash) : '');
}

export function createPortalBrowserHistory() {
  return createBrowserHistory({ parseLocation: () => {
    const { pathname, search, hash } = window.location;
    return { href: pathname + search + hash, pathname, search, hash, state: portalHistoryState(window.history.state) };
  } });
}

export function usePortalLocation() {
  const location = useLocation();
  return useMemo(() => ({
    pathname: location.publicHref.split(/[?#]/, 1)[0] ?? '/',
    search: location.searchStr,
    hash: location.hash ? '#' + location.hash : '',
    key: location.state.__TSR_key ?? location.state.key ?? 'initial',
    state: location.state.portal ?? null,
  }), [location]);
}

export function usePortalNavigate() {
  const router = useRouter();
  return useCallback((target: PortalTarget, options: PortalNavigation = {}) => router.navigate({
    href: portalHref(target),
    replace: options.replace,
    state: { portal: options.state ?? null },
    viewTransition: options.viewTransition,
    resetScroll: false,
    hashScrollIntoView: false,
  }), [router]);
}

export function usePortalSearchParams() {
  const router = useRouter();
  const { search } = usePortalLocation();
  const navigate = usePortalNavigate();
  const update = useCallback((value: SearchUpdate, options?: PortalNavigation) => {
    const { publicHref, searchStr, hash } = router.state.location;
    const pathname = publicHref.split(/[?#]/, 1)[0] ?? '/';
    const params = typeof value === 'function' ? value(new URLSearchParams(searchStr)) : value;
    void navigate({ pathname, search: params.toString(), hash }, options);
  }, [navigate, router]);
  return [useMemo(() => new URLSearchParams(search), [search]), update] as const;
}

type PortalLinkProps = Omit<ComponentPropsWithRef<'a'>, 'href'> & {
  to: PortalTarget;
  replace?: boolean;
  viewTransition?: boolean;
};
export function PortalLink({ to, ref, ...props }: PortalLinkProps) {
  const href = portalHref(to);
  const setRef = useCallback((element: Element | null) => {
    const anchor = element as HTMLAnchorElement | null;
    if (typeof ref === 'function') return ref(anchor);
    if (ref) ref.current = anchor;
  }, [ref]);
  const anchor = useLinkProps({ ...props, to: href, href, resetScroll: false, hashScrollIntoView: false }, setRef);
  // Selection semantics belong to the sidebar/section, not every matching link.
  return <a {...anchor} className={props.className} aria-current={props['aria-current']} />;
}

export function PortalRedirect({ to, state, replace, viewTransition }: PortalNavigation & { to: PortalTarget }) {
  const navigate = usePortalNavigate();
  const href = portalHref(to);
  const notice = state?.notice;
  const focusDirectoryUser = state?.focusDirectoryUser;
  // Let the router finish its current render before committing a redirect.
  useEffect(() => {
    const nextState = notice || focusDirectoryUser !== undefined ? { notice, focusDirectoryUser } : null;
    void navigate(href, { replace, state: nextState, viewTransition });
  }, [navigate, href, replace, viewTransition, notice, focusDirectoryUser]);
  return null;
}

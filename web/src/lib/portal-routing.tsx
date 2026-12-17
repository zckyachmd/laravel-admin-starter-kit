import { createBrowserHistory, Navigate, useLinkProps, useLocation, useRouter } from '@tanstack/react-router';
import { useCallback, useMemo, type ComponentPropsWithRef } from 'react';

import { portalHistoryState, type PortalState } from './portal-url';
export { parsePortalSearch, stringifyPortalSearch } from './portal-url';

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
    pathname: location.pathname,
    search: location.searchStr,
    hash: location.hash ? '#' + location.hash : '',
    key: location.state.__TSR_key ?? location.state.key ?? 'initial',
    state: (location.state as { portal?: PortalState | null }).portal ?? null,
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
    const { pathname, searchStr, hash } = router.state.location;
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
  const anchor = useLinkProps({ ...props, href: portalHref(to), resetScroll: false, hashScrollIntoView: false }, ref);
  // Selection semantics belong to the sidebar/section, not every matching link.
  return <a {...anchor} aria-current={props['aria-current']} />;
}

export function PortalRedirect({ to, state, ...options }: PortalNavigation & { to: PortalTarget }) {
  return <Navigate href={portalHref(to)} {...options} state={{ portal: state ?? null }}
    resetScroll={false} hashScrollIntoView={false} />;
}

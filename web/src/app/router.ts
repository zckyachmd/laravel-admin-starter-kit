import { createRouter, type Router } from '@tanstack/react-router';
import { routeTree } from '@/route-tree.gen';
import { createPortalBrowserHistory, parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-routing';
import { consumeRegistrationFragment } from '@/features/auth/api/registration-api';
import { consumeInvitationLocation } from '@/features/invitations';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { consumeAccountEmailFragment } from '@/features/account/api/account-email';
import { configurePortalPaths, workspacePaths } from './portal-paths';
import { seedTeamInvitationToken } from './portal-route-entries';

export { OutsidePortalEntry } from './portal-route-entries';

type PortalRouter = Router<typeof routeTree, 'preserve'>;

export function createPortalRouter(): PortalRouter | null {
  const capabilities = authCapabilities();
  configurePortalPaths(capabilities.portal_prefix);
  const basepath = capabilities.portal_prefix ? '/' + capabilities.portal_prefix : '/';
  const { pathname } = window.location;
  // Serving a branded 404 document outside the prefix must not mount a real portal route.
  if (basepath !== '/' && pathname !== basepath && !pathname.startsWith(basepath + '/')) return null;

  consumeAccountEmailFragment(workspacePaths.account);
  consumeRegistrationFragment(workspacePaths.login);
  // Strip recovery and invitation material before the router retains its initial location.
  seedTeamInvitationToken(consumeInvitationLocation(window.location, window.history, workspacePaths.teamInvitation));
  if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  return createRouter({
    routeTree,
    basepath,
    history: createPortalBrowserHistory(),
    parseSearch: parsePortalSearch,
    stringifySearch: stringifyPortalSearch,
    trailingSlash: 'preserve',
    notFoundMode: 'root',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: PortalRouter;
  }
}

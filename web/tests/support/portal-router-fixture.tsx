import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { parsePortalSearch, stringifyPortalSearch } from '@/lib/portal-routing';

// For static markup tests whose subject needs links/location but not route matching.
export function PortalRouterFixture({ children, initialEntries = ['/'] }: { children: ReactNode; initialEntries?: string[] }) {
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory({ initialEntries }),
    parseSearch: parsePortalSearch, stringifySearch: stringifyPortalSearch });
  return <RouterContextProvider router={router}>{children}</RouterContextProvider>;
}

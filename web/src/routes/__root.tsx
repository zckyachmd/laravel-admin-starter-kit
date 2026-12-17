import { createRootRoute } from '@tanstack/react-router';
import { RouteChrome } from '@/app/route-chrome';
import { RuntimeErrorPage, UnavailablePage } from '@/app/portal-route-entries';

export const Route = createRootRoute({
  component: RouteChrome,
  errorComponent: RuntimeErrorPage,
  notFoundComponent: () => <UnavailablePage notFound />,
});

import { createFileRoute } from '@tanstack/react-router';
import { validatePortalQuery } from '@/lib/portal-url';
import { workspaceRouteOptions } from '@/app/workspace-routes';

export const Route = createFileRoute('/_workspace/_users/users')({ ...workspaceRouteOptions('users'), validateSearch: validatePortalQuery });

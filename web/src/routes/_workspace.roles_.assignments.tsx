import { createFileRoute } from '@tanstack/react-router';
import { RoleAssignmentsRoute, workspaceRouteOptions } from '@/app/workspace-routes';
import { validatePortalQuery } from '@/lib/portal-url';

export const Route = createFileRoute('/_workspace/roles_/assignments')({
  staticData: workspaceRouteOptions('roles').staticData,
  validateSearch: validatePortalQuery,
  component: RoleAssignmentsRoute,
});

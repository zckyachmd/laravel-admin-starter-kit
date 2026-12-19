import { createFileRoute } from '@tanstack/react-router';
import { RolesEditorRoute, workspaceRouteOptions } from '@/app/workspace-routes';
import { validatePortalQuery } from '@/lib/portal-url';

export const Route = createFileRoute('/_workspace/roles_/create')({
  staticData: workspaceRouteOptions('roles').staticData,
  validateSearch: validatePortalQuery,
  component: RolesEditorRoute,
});

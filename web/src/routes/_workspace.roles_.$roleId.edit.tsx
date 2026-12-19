import { createFileRoute, notFound } from '@tanstack/react-router';
import { RolesEditorRoute, workspaceRouteOptions } from '@/app/workspace-routes';
import { validatePortalQuery } from '@/lib/portal-url';

export const Route = createFileRoute('/_workspace/roles_/$roleId/edit')({
  staticData: workspaceRouteOptions('roles').staticData,
  validateSearch: validatePortalQuery,
  beforeLoad: ({ params }) => {
    if (!/^[1-9][0-9]{0,14}$/.test(params.roleId)) throw notFound({ routeId: '__root__' });
  },
  component: EditRole,
});

function EditRole() {
  return <RolesEditorRoute roleId={Number(Route.useParams().roleId)}/>;
}

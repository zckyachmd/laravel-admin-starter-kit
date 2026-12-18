import { createFileRoute, notFound } from '@tanstack/react-router';
import { ScopedTeamRoute, workspaceRouteOptions } from '@/app/workspace-routes';
import { isPublicEntityId } from '@/lib/public-entity-id';
import { validatePortalQuery } from '@/lib/portal-url';

export const Route = createFileRoute('/_workspace/teams_/$teamId_/access-requests')({
  component: ScopedTeamPage,
  validateSearch: validatePortalQuery,
  beforeLoad: ({ params }) => {
    if (!isPublicEntityId(params.teamId)) throw notFound({ routeId: '__root__' });
  },
  staticData: workspaceRouteOptions('teams').staticData,
});

function ScopedTeamPage() {
  return <ScopedTeamRoute teamId={Route.useParams().teamId} destination="access-requests" />;
}

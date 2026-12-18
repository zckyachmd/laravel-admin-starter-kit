import { isPublicEntityId } from '@/lib/public-entity-id';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { validatePortalQuery } from '@/lib/portal-url';
import { UserDetailRoute, workspaceRouteOptions } from '@/app/workspace-routes';

export const Route = createFileRoute('/_workspace/_users/users_/$userId')({
  component: UserDetailPage,
  validateSearch: validatePortalQuery,
  beforeLoad: ({ params }) => {
    if (!isPublicEntityId(params.userId)) throw notFound({ routeId: '__root__' });
  },
  staticData: { workspace: { ...workspaceRouteOptions('users').staticData.workspace,
    title: (locale) => locale === 'id' ? 'Detail pengguna' : 'User details' } },
});

function UserDetailPage() {
  return <UserDetailRoute id={Route.useParams().userId} />;
}

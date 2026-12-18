import { createFileRoute } from '@tanstack/react-router';
import { UsersQueryRoute } from '@/app/workspace-routes';

export const Route = createFileRoute('/_workspace/_users')({
  component: UsersQueryRoute,
  staticData: { portal: { progressGroup: 'user-directory' } },
});

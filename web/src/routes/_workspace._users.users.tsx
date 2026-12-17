import { createFileRoute } from '@tanstack/react-router';
import { workspaceRouteOptions } from '@/app/workspace-routes';

export const Route = createFileRoute('/_workspace/_users/users')(workspaceRouteOptions('users'));

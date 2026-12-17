import { createFileRoute } from '@tanstack/react-router';
import { workspaceRouteOptions } from '@/app/workspace-routes';

export const Route = createFileRoute('/_workspace/access-requests')(workspaceRouteOptions('accessRequests'));

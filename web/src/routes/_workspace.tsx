import { createFileRoute } from '@tanstack/react-router';
import { WorkspaceEntry } from '@/app/portal-route-entries';

export const Route = createFileRoute('/_workspace')({
  component: WorkspaceEntry,
});

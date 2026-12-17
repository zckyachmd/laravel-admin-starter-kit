import { createFileRoute } from '@tanstack/react-router';
import { PortalEntry } from '@/app/portal-route-entries';

export const Route = createFileRoute('/')({
  component: PortalEntry,
});

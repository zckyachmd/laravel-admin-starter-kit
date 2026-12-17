import { createFileRoute } from '@tanstack/react-router';
import { GuestSessionLayout } from '@/app/portal-route-entries';

export const Route = createFileRoute('/_guest')({
  component: GuestSessionLayout,
});

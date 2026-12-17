import { createFileRoute } from '@tanstack/react-router';
import { LoginEntry } from '@/app/portal-route-entries';

export const Route = createFileRoute('/_guest/login')({
  component: LoginEntry,
});

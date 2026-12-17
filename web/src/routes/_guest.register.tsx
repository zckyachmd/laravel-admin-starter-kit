import { createFileRoute } from '@tanstack/react-router';
import { RegistrationEntry } from '@/app/portal-route-entries';
import { authCapabilities } from '@/lib/api/auth-capabilities';

export const Route = createFileRoute('/_guest/register')({
  component: RegistrationEntry,
  staticData: { portal: { title: (locale) => authCapabilities().registration === true ? (locale === 'id' ? 'Daftar' : 'Create account') : undefined } },
});

import { createFileRoute } from '@tanstack/react-router';
import { ForgotPasswordEntry } from '@/app/portal-route-entries';
import { authCapabilities } from '@/lib/api/auth-capabilities';

export const Route = createFileRoute('/_guest/forgot-password')({
  component: ForgotPasswordEntry,
  staticData: { portal: { title: (locale) => authCapabilities().password_recovery !== 'off' ? (locale === 'id' ? 'Lupa Kata Sandi' : 'Forgot Password') : undefined } },
});

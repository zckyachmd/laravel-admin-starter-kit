import { createFileRoute } from '@tanstack/react-router';
import { ResetPasswordEntry } from '@/app/portal-route-entries';
import { authCapabilities } from '@/lib/api/auth-capabilities';

export const Route = createFileRoute('/_guest/reset-password')({
  component: ResetPasswordEntry,
  staticData: { portal: { title: (locale) => authCapabilities().password_recovery !== 'off' ? (locale === 'id' ? 'Atur Ulang Kata Sandi' : 'Reset Password') : undefined } },
});

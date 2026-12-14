export type RecoveryMode = 'email' | 'preview';

export function readRecoveryMode(): RecoveryMode | undefined {
  const mode = typeof document === 'undefined' ? undefined
    : document.querySelector<HTMLMetaElement>('meta[name="account-password-recovery"]')?.content;
  return mode === 'email' || mode === 'preview' ? mode : undefined;
}

export type RecoveryLink = { email: string; token: string };
export type ResetPasswordInput = RecoveryLink & { password: string; password_confirmation: string };

type RecoveryFailure = { status: 404 | 409 | 419 | 429 } | { status: 422; passwordPolicy?: boolean };
export type RequestPasswordReset = (input: { email: string }) => Promise<
  { status: 202 } | RecoveryFailure
>;
export type ResetPassword = (input: ResetPasswordInput) => Promise<{ status: 204 } | RecoveryFailure>;

export function parseRecoveryFragment(fragment: string): RecoveryLink | null {
  const params = new URLSearchParams(fragment.startsWith('#') ? fragment.slice(1) : fragment);
  const [email, duplicateEmail] = params.getAll('email');
  const [token, duplicateToken] = params.getAll('token');
  if (duplicateEmail !== undefined || duplicateToken !== undefined) return null;
  return email?.trim() && token?.trim() ? { email, token } : null;
}

export function recoveryError(status: number | undefined, mode: 'request' | 'reset') {
  switch (status) {
    case 404: return 'unavailable';
    case 409: return 'activeSession';
    case 419: return 'csrf';
    case 429: return 'limited';
    case 422: return mode === 'reset' ? 'invalidLink' : 'invalidEmail';
    default: return 'failed';
  }
}

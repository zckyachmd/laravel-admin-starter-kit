import { IdentityError } from './api/auth-api';

export const authCopy = {
  en: {
    signIn: 'Sign in',
    signInTitle: 'Sign in to your account',
    skip: 'Skip to content',
    workspace: 'Administration workspace',
    welcome: 'One place to access your workspace.',
    introNote: 'Use your registered account to access your workspace.',
    description: 'Sign in to continue to your administration workspace.',
    authenticatorEnabled: 'Authenticator enabled. Sign in again with a new code.',
    authenticator: 'Verify your identity',
    authenticatorDescription: 'Enter the six-digit code from your authenticator app.',
    authenticatorCode: 'Authenticator code',
    authenticatorVerify: 'Verify',
    authenticatorVerifying: 'Verifying…',
    authenticatorInvalid: 'That code didn’t work. Enter a new code from your authenticator.',
    authenticatorEnded: 'The verification session ended. Sign in again.',
    authenticatorFailed: 'We couldn’t verify your code. Try again.',
    authenticatorBack: 'Back to sign in',
    signOut: 'Sign out',
    session: 'Signed-in session',
    email: 'Email address',
    password: 'Password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    checking: 'Checking your session…',
    signingIn: 'Signing in…',
    signingOut: 'Signing out…',
    retry: 'Check session again',
    checkFailed: 'We couldn’t check your session. Try again.',
    passwordChanged: 'Password changed. Sign in with your new password.',
    expired: 'Your session has ended. Sign in to continue.',
    forbidden: 'Access was denied. Contact your administrator if this continues.',
    csrf: 'The security check expired or is unavailable. Try again.',
    invalid: 'Sign-in failed. Check your email and password and try again.',
    limited: 'Too many attempts. Wait a moment before trying again.',
    signInFailed: 'We couldn’t complete sign-in. Try again.',
    signOutFailed: 'We couldn’t complete sign-out. Try again.',
  },
  id: {
    signIn: 'Masuk',
    signInTitle: 'Masuk ke akun',
    skip: 'Lewati ke konten',
    workspace: 'Ruang kerja admin',
    welcome: 'Satu pintu masuk ke ruang kerjamu.',
    introNote: 'Gunakan akun yang terdaftar untuk mengakses ruang kerjamu.',
    description: 'Masuk untuk melanjutkan ke ruang kerja admin.',
    authenticatorEnabled: 'Autentikator aktif. Masuk kembali dengan kode baru.',
    authenticator: 'Verifikasi identitas',
    authenticatorDescription: 'Masukkan kode enam digit dari aplikasi autentikator.',
    authenticatorCode: 'Kode autentikator',
    authenticatorVerify: 'Verifikasi',
    authenticatorVerifying: 'Memverifikasi…',
    authenticatorInvalid: 'Kode tidak cocok. Masukkan kode baru dari autentikator.',
    authenticatorEnded: 'Sesi verifikasi berakhir. Silakan masuk lagi.',
    authenticatorFailed: 'Kode belum dapat diverifikasi. Coba lagi.',
    authenticatorBack: 'Kembali ke halaman masuk',
    signOut: 'Keluar',
    session: 'Sesi aktif',
    email: 'Alamat email',
    password: 'Kata sandi',
    showPassword: 'Tampilkan kata sandi',
    hidePassword: 'Sembunyikan kata sandi',
    checking: 'Memeriksa sesi Anda…',
    signingIn: 'Sedang masuk…',
    signingOut: 'Sedang keluar…',
    retry: 'Periksa sesi lagi',
    checkFailed: 'Sesi Anda tidak dapat diperiksa. Coba lagi.',
    passwordChanged: 'Kata sandi telah diubah. Masuk dengan kata sandi baru Anda.',
    expired: 'Sesi Anda telah berakhir. Masuk untuk melanjutkan.',
    forbidden: 'Akses ditolak. Hubungi administrator jika masalah berlanjut.',
    csrf: 'Pemeriksaan keamanan kedaluwarsa atau tidak tersedia. Coba lagi.',
    invalid: 'Gagal masuk. Periksa email dan kata sandi Anda, lalu coba lagi.',
    limited: 'Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.',
    signInFailed: 'Proses masuk tidak dapat diselesaikan. Coba lagi.',
    signOutFailed: 'Proses keluar tidak dapat diselesaikan. Coba lagi.',
  },
};

export type AuthLocale = keyof typeof authCopy;
type Failure = 'authenticatorFailed' | 'checkFailed' | 'signInFailed' | 'signOutFailed';

export function authError<Fallback extends Failure | 'saveFailed'>(error: unknown, fallback: Fallback) {
  switch (error instanceof IdentityError ? error.status : undefined) {
    case 403: return 'forbidden';
    case 419: return 'csrf';
    case 422: return 'invalid';
    case 429: return 'limited';
    default: return fallback;
  }
}

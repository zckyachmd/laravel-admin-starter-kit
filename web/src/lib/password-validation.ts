// Keep aligned with NewAccountPassword and BcryptPasswordInput on the API.
export function newPasswordError(password: string) {
  if ([...password].length < 8) return 'tooShort';
  if (new TextEncoder().encode(password).length > 72) return 'tooLong';
  if (password.includes('\0')) return 'invalidFormat';
}

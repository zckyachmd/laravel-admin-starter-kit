export class ApiHttpError extends Error {
  constructor(readonly status: number, readonly retryAfter?: string | null) {
    super(`API request failed (${status})`);
  }
}

export class InvalidApiResponse extends Error {
  constructor() {
    super('API returned an unexpected response.');
  }
}

export function sensitiveProofErrorField(errors: object | undefined) {
  return (['totp_code', 'password'] as const).find((field) =>
    errors != null && Object.hasOwn(errors, field));
}

// Only surface known field keys. Server text is not suitable as public UI copy.
export function validationErrorFields<Field extends string>(content: unknown, allowed: readonly Field[]): Field[] | null {
  const errors = content && typeof content === 'object' && 'errors' in content ? content.errors : undefined;
  if (!errors || typeof errors !== 'object') return null;
  return allowed.filter((field) => Object.hasOwn(errors, field));
}

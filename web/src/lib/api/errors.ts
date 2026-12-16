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

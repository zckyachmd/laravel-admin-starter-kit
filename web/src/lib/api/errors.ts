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

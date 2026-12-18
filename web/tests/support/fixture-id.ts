// Deterministic wire IDs for mocked fixtures; real HTTP fixtures use API-issued UUIDs.
export function fixtureId(seed: number): string {
  return '019b0000-0000-7000-8000-' + seed.toString(16).padStart(12, '0');
}

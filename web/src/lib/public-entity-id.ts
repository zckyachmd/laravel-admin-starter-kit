const publicEntityId = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isPublicEntityId(value: unknown): value is string {
  return typeof value === 'string' && publicEntityId.test(value);
}

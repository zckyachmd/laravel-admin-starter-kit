import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders, readSession } from '@/features/auth';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/generated/v1';

export type RoleDefinition = components['schemas']['PortalRoleDefinition'];
export type RoleCatalog = components['schemas']['PortalRoleDefinitionCatalog'];
type RoleFields = components['schemas']['WritePortalRoleDefinition'];

export class RoleWriteError extends ApiHttpError {
  constructor(status: number, readonly field?: 'name' | 'permissions' | 'password' | 'totp_code') {
    super(status);
  }
}

export async function readRoles(signal: AbortSignal): Promise<RoleCatalog | null> {
  const result = await api.GET('/api/v1/access/roles', { signal });
  if (result.response.status === 403 || result.response.status === 404) return null;
  if (result.response.status !== 200) throw new ApiHttpError(result.response.status);
  if (!result.data) throw new InvalidApiResponse();
  return result.data.data;
}

export async function saveRole(id: number | undefined, fields: RoleFields, signal: AbortSignal): Promise<RoleDefinition> {
  const header = await csrfHeaders(signal);
  const result = id === undefined
    ? await api.POST('/api/v1/access/roles', { params: { header }, body: fields, signal })
    : await api.PATCH('/api/v1/access/roles/{role}', { params: { path: { role: id }, header }, body: fields, signal });
  const status = result.response.status;
  if (status === (id === undefined ? 201 : 200) && result.data) return result.data.data;
  if (status === 419 && !signal.aborted && await readSession(signal) === null) throw new ApiHttpError(401);
  if (status === 422 && result.error && 'errors' in result.error) {
    const keys = Object.keys(result.error.errors ?? {});
    const field = (['totp_code', 'password', 'name', 'permissions'] as const)
      .find((key) => keys.some((candidate) => candidate === key || candidate.startsWith(key + '.')));
    throw new RoleWriteError(status, field);
  }
  throw new ApiHttpError(status);
}

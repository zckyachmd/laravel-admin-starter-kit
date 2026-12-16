import { ApiHttpError, InvalidApiResponse, sensitiveProofErrorField } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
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

export async function readRoles(signal: AbortSignal, teamId?: number, page = 1) {
  const team = teamId === undefined ? undefined
    : await api.GET('/api/v1/teams/{team}/roles', { signal, params: { path: { team: teamId }, query: { page } } });
  const result = team ?? await api.GET('/api/v1/access/roles', { signal });
  if (result.response.status === 403 || result.response.status === 404) return null;
  if (result.response.status !== 200) throw new ApiHttpError(result.response.status);
  if (!result.data) throw new InvalidApiResponse();
  return { catalog: result.data.data, lastPage: team?.data?.meta.last_page ?? 1 };
}

export async function saveRole(role: Pick<RoleDefinition, 'id' | 'definition_revision'> | undefined, fields: RoleFields, accountId: number, signal: AbortSignal, teamId?: number): Promise<RoleDefinition> {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  const options = { body: fields, signal };
  const result = teamId === undefined
    ? role === undefined
      ? await api.POST('/api/v1/access/roles', { ...options, params: { header } })
      : await api.PATCH('/api/v1/access/roles/{role}', { ...options, params: { path: { role: role.id }, header: { ...header, 'If-Match': JSON.stringify(String(role.definition_revision)) } } })
    : role === undefined
      ? await api.POST('/api/v1/teams/{team}/roles', { ...options, params: { path: { team: teamId }, header } })
      : await api.PATCH('/api/v1/teams/{team}/roles/{role}', { ...options, params: { path: { team: teamId, role: role.id }, header: { ...header, 'If-Match': JSON.stringify(String(role.definition_revision)) } } });
  const status = result.response.status;
  if (status === (role === undefined ? 201 : 200) && result.data) return result.data.data;
  if (status === 419 && await sessionConfirmedExpired(signal)) throw new ApiHttpError(401);
  if (status === 422 && result.error && 'errors' in result.error) {
    const keys = Object.keys(result.error.errors ?? {});
    const field = sensitiveProofErrorField(result.error.errors) ?? (['name', 'permissions'] as const)
      .find((key) => keys.some((candidate) => candidate === key || candidate.startsWith(key + '.')));
    throw new RoleWriteError(status, field);
  }
  throw new ApiHttpError(status);
}

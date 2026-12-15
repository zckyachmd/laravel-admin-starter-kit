import { csrfHeaders, IdentityError } from '@/features/auth';

export type PortalRole = { id: number; name: string; permissions: string[]; is_system: boolean };
export type RoleCatalog = { roles: PortalRole[]; permissions: string[]; requires_totp?: boolean };
type RoleFields = { name: string; permissions: string[]; password: string; totp_code?: string };

export class RoleWriteError extends IdentityError {
  constructor(status: number, readonly field?: 'name' | 'permissions' | 'password' | 'totp_code') {
    super(status);
  }
}

const endpoint = '/api/v1/access/roles';

export async function readRoles(signal: AbortSignal): Promise<RoleCatalog | null> {
  const response = await fetch(endpoint, { signal, credentials: 'same-origin', headers: { Accept: 'application/json' } });
  if (response.status === 403 || response.status === 404) return null;
  if (response.status !== 200) throw new IdentityError(response.status);
  const { data } = await response.json() as { data: RoleCatalog };
  return data;
}

export async function saveRole(id: number | undefined, fields: RoleFields, signal: AbortSignal): Promise<PortalRole> {
  const response = await fetch(id === undefined ? endpoint : `${endpoint}/${id}`, {
    method: id === undefined ? 'POST' : 'PATCH', credentials: 'same-origin', signal,
    headers: { ...await csrfHeaders(signal), Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
  if (response.status !== (id === undefined ? 201 : 200)) {
    if (response.status === 422) {
      const parsed = await response.json().catch(() => undefined) as { errors?: Record<string, unknown> } | undefined;
      const field = (['totp_code', 'password', 'name', 'permissions'] as const).find((key) =>
        Object.keys(parsed?.errors ?? {}).some((candidate) => candidate === key || candidate.startsWith(key + '.')));
      throw new RoleWriteError(response.status, field);
    }
    throw new RoleWriteError(response.status);
  }
  const { data } = await response.json() as { data: PortalRole };
  return data;
}

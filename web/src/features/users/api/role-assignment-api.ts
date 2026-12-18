import { ApiHttpError, InvalidApiResponse, sensitiveProofErrorField } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';

type Assignments = operations['listPortalUserRoleAssignments'];
export type RoleAssignments = Assignments['responses'][200]['content']['application/json']['data'];
export type AssignableRole = RoleAssignments['roles'][number];
type Proof = operations['assignPortalUserCustomRole']['requestBody']['content']['application/json'];

export class RoleAssignmentError extends ApiHttpError {
  constructor(status: number, readonly field?: 'password' | 'totp_code') {
    super(status);
  }
}

export async function readRoleAssignments(user: string, signal: AbortSignal, teamId?: string, page = 1) {
  const team = teamId === undefined ? undefined
    : await api.GET('/api/v1/teams/{team}/users/{user}/role-assignment', { params: { path: { team: teamId, user }, query: { page } }, signal });
  const { response, data } = team ?? await api.GET('/api/v1/users/{user}/custom-roles', { params: { path: { user } }, signal });
  if (response.status !== 200 || !data) throw new RoleAssignmentError(response.status);
  return { assignments: data.data, lastPage: team?.data?.meta.last_page ?? 1 };
}

export async function writeRoleAssignment(user: string, role: number, assigned: boolean, proof: Proof, accountId: string, signal: AbortSignal, teamId?: string) {
  const headers = { ...await csrfHeaders(signal), 'X-Expected-Account': String(accountId) };
  const options = { params: { path: { user, role }, header: headers }, body: proof, signal };
  const { response, data, error } = teamId !== undefined
    ? await api.PUT('/api/v1/teams/{team}/users/{user}/role-assignment', {
      params: { path: { team: teamId, user }, header: headers }, body: { password: proof.password, totp_code: proof.totp_code ?? undefined, role_id: role, assigned }, signal,
    })
    : assigned
      ? await api.PUT('/api/v1/users/{user}/custom-roles/{role}', options)
      : await api.DELETE('/api/v1/users/{user}/custom-roles/{role}', options);
  if (response.status === 200) {
    if (data?.data?.role_id !== role || data.data.assigned !== assigned) throw new InvalidApiResponse();
    return data.data;
  }
  if (response.status === 419 && await sessionConfirmedExpired(signal)) throw new RoleAssignmentError(401);
  const field = response.status === 422
    ? sensitiveProofErrorField(error?.errors)
    : undefined;
  throw new RoleAssignmentError(response.status, field);
}

import createClient from 'openapi-fetch';
import { csrfHeaders, IdentityError, readSession } from '@/features/auth';

export type AssignableRole = { id: number; name: string; permissions: string[]; assigned: boolean; assignable: boolean };
export type RoleAssignments = { roles: AssignableRole[]; requires_totp: boolean };
type Proof = { password: string; totp_code?: string };
type Result<T> = { content: { 'application/json': T } };
type Failure = Result<{ message: string; errors?: Record<string, string[]> }>;
type Write = {
  parameters: { path: { user: number; role: number }; header: { 'X-XSRF-TOKEN': string } };
  requestBody: Result<Proof>;
  responses: { 200: Result<{ data: { role_id: number; assigned: boolean } }>; default: Failure };
};

// Replaced by the generated paths when the assignment API contract lands.
type AssignmentPaths = {
  '/api/v1/users/{user}/custom-roles': {
    get: {
      parameters: { path: { user: number } };
      responses: { 200: Result<{ data: RoleAssignments }>; default: Failure };
    };
  };
  '/api/v1/users/{user}/custom-roles/{role}': { put: Write; delete: Write };
};
const api = createClient<AssignmentPaths>({ credentials: 'same-origin', headers: { Accept: 'application/json' } });

export class RoleAssignmentError extends IdentityError {
  constructor(status: number, readonly field?: 'password' | 'totp_code') {
    super(status);
  }
}

export async function readRoleAssignments(user: number, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/users/{user}/custom-roles', { params: { path: { user } }, signal });
  if (response.status !== 200 || !data) throw new RoleAssignmentError(response.status);
  return data.data;
}

export async function writeRoleAssignment(user: number, role: number, assigned: boolean, proof: Proof, signal: AbortSignal) {
  const headers = await csrfHeaders(signal);
  const options = { params: { path: { user, role }, header: headers }, body: proof, signal };
  const { response, data, error } = assigned
    ? await api.PUT('/api/v1/users/{user}/custom-roles/{role}', options)
    : await api.DELETE('/api/v1/users/{user}/custom-roles/{role}', options);
  if (response.status === 200 && data?.data.role_id === role && data.data.assigned === assigned) return data.data;
  if (response.status === 419 && !signal.aborted && await readSession(signal) === null) throw new RoleAssignmentError(401);
  const field = response.status === 422
    ? (['totp_code', 'password'] as const).find((key) => error?.errors?.[key])
    : undefined;
  throw new RoleAssignmentError(response.status, field);
}

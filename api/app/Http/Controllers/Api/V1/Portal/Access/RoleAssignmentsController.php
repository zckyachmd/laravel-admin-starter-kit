<?php

namespace App\Http\Controllers\Api\V1\Portal\Access;

use App\Actions\Portal\Access\ManageRoleAssignments;
use App\Http\Requests\V1\Portal\Access\WriteRoleAssignmentRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class RoleAssignmentsController
{
    public function index(Request $request, ManageRoleAssignments $roles, string $user): JsonResponse
    {
        return response()->json(['data' => $roles->forUser($request->user(), $this->id($user))]);
    }

    public function update(WriteRoleAssignmentRequest $request, ManageRoleAssignments $roles, string $user, string $role): JsonResponse
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403);

        return response()->json(['data' => $roles->write(
            $request->user()->id,
            $this->id($user),
            $this->id($role),
            $request->isMethod('PUT'),
            $request->validated('password'),
            $request->validated('totp_code'),
        )]);
    }

    private function id(string $value): int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT);
        abort_if($id === false, 404);

        return $id;
    }
}

<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManageRoleDefinitions;
use App\Http\Requests\V1\Access\WriteRoleDefinitionRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class RoleDefinitionsController
{
    public function index(Request $request, ManageRoleDefinitions $definitions): JsonResponse
    {
        return response()->json(['data' => $definitions->catalog($request->user())]);
    }

    public function store(WriteRoleDefinitionRequest $request, ManageRoleDefinitions $definitions): JsonResponse
    {
        return $this->write($request, $definitions, null);
    }

    public function update(WriteRoleDefinitionRequest $request, ManageRoleDefinitions $definitions, string $role): JsonResponse
    {
        $roleId = filter_var($role, FILTER_VALIDATE_INT);
        abort_if($roleId === false, 404);

        return $this->write($request, $definitions, $roleId);
    }

    private function write(WriteRoleDefinitionRequest $request, ManageRoleDefinitions $definitions, ?int $roleId): JsonResponse
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403);

        return response()->json(['data' => $definitions->write(
            $request->user()->id,
            $roleId,
            $request->expectedRevision(),
            $request->validated('name'),
            $request->validated('permissions'),
            $request->validated('password'),
            $request->validated('totp_code'),
        )], $roleId === null ? 201 : 200);
    }
}

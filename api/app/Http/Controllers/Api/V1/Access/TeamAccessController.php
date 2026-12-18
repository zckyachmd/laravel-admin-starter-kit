<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Teams\ManageTeamAccess;
use App\Http\Requests\V1\Access\WriteRoleAssignmentRequest;
use App\Http\Requests\V1\Access\WriteRoleDefinitionRequest;
use App\Http\Requests\V1\Access\WriteTeamRoleAssignmentRequest;
use App\Listeners\TraceApiRequest;
use App\Models\Team;
use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class TeamAccessController
{
    public function __construct(private ManageTeamAccess $access) {}

    public function roles(Request $request): JsonResponse
    {
        return $this->index($request);
    }

    public function assignments(Request $request): JsonResponse
    {
        return $this->index($request, PublicIds::userKey($request->route('user')));
    }

    public function store(WriteRoleDefinitionRequest $request): JsonResponse
    {
        return $this->write($request);
    }

    public function update(WriteRoleDefinitionRequest $request): JsonResponse
    {
        return $this->write($request, (int) $request->route('role'));
    }

    public function assign(WriteTeamRoleAssignmentRequest $request): JsonResponse
    {
        $this->checkOrigin($request);
        [$team, $actor] = $this->scope($request);

        return response()->json(['data' => $this->access->assign(
            $team, $actor->id, PublicIds::userKey($request->route('user')), $request->validated('role_id'), $request->validated('assigned'),
            $request->validated('password'), $request->validated('totp_code'), TraceApiRequest::requestId($request),
        )]);
    }

    public function removeMember(WriteRoleAssignmentRequest $request): Response
    {
        $this->checkOrigin($request);
        [$team, $actor] = $this->scope($request);
        $this->access->removeMember($team, $actor->id, PublicIds::userKey($request->route('user')), $request->validated('password'), $request->validated('totp_code'), TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    private function index(Request $request, ?string $userId = null): JsonResponse
    {
        [$team, $actor] = $this->scope($request);
        $page = $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:10000'], 'per_page' => ['sometimes', 'integer', 'min:1', 'max:100']]);

        return response()->json($this->access->index($team, $actor, (int) ($page['page'] ?? 1), (int) ($page['per_page'] ?? 25), $userId));
    }

    private function write(WriteRoleDefinitionRequest $request, ?int $roleId = null): JsonResponse
    {
        $this->checkOrigin($request);
        [$team, $actor] = $this->scope($request);

        return response()->json(['data' => $this->access->writeRole(
            $team, $actor->id, $roleId, $request->expectedRevision(), $request->validated('name'), $request->validated('permissions'),
            $request->validated('password'), $request->validated('totp_code'), TraceApiRequest::requestId($request),
        )], $roleId === null ? 201 : 200);
    }

    /** @return array{Team,User} */
    private function scope(Request $request): array
    {
        $team = $request->attributes->get(Team::class);
        $actor = $request->user();
        abort_unless($team instanceof Team, 404);
        abort_unless($actor instanceof User, 403);

        return [$team, $actor];
    }

    private function checkOrigin(Request $request): void
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403);
    }
}

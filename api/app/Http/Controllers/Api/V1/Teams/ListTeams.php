<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\ManageTeamLifecycle;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class ListTeams
{
    public function __invoke(Request $request, TeamWorkspaceAccess $workspace): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor instanceof User && $workspace->canObserve($actor), 403);

        $filters = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'between:1,10000'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
            'status' => ['sometimes', Rule::in(['active', 'archived'])],
            'sort' => ['sometimes', Rule::in(['name_asc', 'name_desc', 'members_asc', 'members_desc', 'owner_asc', 'owner_desc', 'status_asc', 'status_desc'])],
        ]);
        $query = Team::query()->select(['teams.id', 'teams.name', 'teams.description', 'teams.archived_at', 'owner.id as owner_id', 'owner.name as owner_name'])
            ->leftJoin('users as owner', 'owner.id', '=', 'teams.owner_user_id')->withCount('members');
        if (isset($filters['status'])) {
            $filters['status'] === 'active' ? $query->active() : $query->whereNotNull('teams.archived_at');
        }
        $search = trim($filters['q'] ?? '');
        if ($search !== '') {
            $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(fn ($matches) => $matches
                ->whereRaw("LOWER(teams.name) LIKE LOWER(?) ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(owner.name) LIKE LOWER(?) ESCAPE '!'", [$pattern]));
        }

        match ($filters['sort'] ?? 'name_asc') {
            'members_asc' => $query->orderBy('members_count'),
            'members_desc' => $query->orderByDesc('members_count'),
            'name_desc' => $query->orderByRaw('LOWER(teams.name) DESC'),
            'owner_asc' => $query->orderByRaw('CASE WHEN owner.id IS NULL THEN 1 ELSE 0 END')->orderByRaw('LOWER(owner.name)'),
            'owner_desc' => $query->orderByRaw('CASE WHEN owner.id IS NULL THEN 1 ELSE 0 END')->orderByRaw('LOWER(owner.name) DESC'),
            'status_asc' => $query->orderByRaw('CASE WHEN teams.archived_at IS NULL THEN 0 ELSE 1 END'),
            'status_desc' => $query->orderByRaw('CASE WHEN teams.archived_at IS NULL THEN 1 ELSE 0 END'),
            default => null,
        };
        if (($filters['sort'] ?? null) !== 'name_desc') {
            $query->orderByRaw('LOWER(teams.name)');
        }
        $page = $query->orderBy('teams.id')->paginate(perPage: (int) ($filters['per_page'] ?? 25), page: (int) ($filters['page'] ?? 1));

        return response()->json([
            'data' => $page->getCollection()->map(static fn (Team $team): array => [
                'id' => $team->id, 'name' => $team->name, 'description' => $team->getAttribute('description'),
                'owner' => $team->getAttribute('owner_id') === null ? null : ['id' => $team->getAttribute('owner_id'), 'name' => $team->getAttribute('owner_name')],
                'status' => $team->archived_at === null ? 'active' : 'archived',
                'member_count' => (int) $team->getAttribute('members_count'),
            ])->values(),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(), 'total' => $page->total(), 'summary' => ['active' => Team::query()->active()->count(), 'archived' => Team::query()->whereNotNull('archived_at')->count()],
                'can_create' => $actor->email_verified_at !== null && app(PortalPermissions::class)->allows($actor, PermissionCatalog::CREATE_TEAMS),
            ],
        ]);
    }
    public function store(Request $request, ManageTeamLifecycle $teams): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->email_verified_at !== null
            && app(PortalPermissions::class)->allows($actor, PermissionCatalog::CREATE_TEAMS), 403);
        $input = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);
        try {
            $team = $teams->createFromPortal($actor, trim($input['name']), $input['description'] ?? null);
        } catch (DomainException) {
            abort(503);
        }

        return response()->json(['data' => [
            'id' => $team->id, 'name' => $team->name, 'description' => $team->getAttribute('description'),
            'owner' => ['id' => $actor->id, 'name' => $actor->name], 'member_count' => 1, 'status' => 'active',
        ]], 201);
    }
}

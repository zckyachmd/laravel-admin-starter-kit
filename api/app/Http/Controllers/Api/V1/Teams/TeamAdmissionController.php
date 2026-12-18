<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\AddTeamMember;
use App\Actions\Teams\InvitationAvailability;
use App\Actions\Teams\ManageTeamInvitations;
use App\Actions\Teams\TeamAdmissionCandidates;
use App\Http\Requests\V1\Teams\TeamInvitationProofRequest;
use App\Http\Requests\V1\Teams\WriteTeamAdmissionRequest;
use App\Listeners\TraceApiRequest;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\SensitiveActionProof;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class TeamAdmissionController
{
    public function __construct(private ManageTeamInvitations $invitations, private AddTeamMember $members) {}

    public function capabilities(Request $request, SensitiveActionProof $proof): JsonResponse
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $actor = $this->actor($request);
        $add = $this->members->availableFor($actor, $team->id);
        $invite = ! $add && InvitationAvailability::availableFor($request) && $this->invitations->availableFor($actor, $team->id);

        return response()->json(['data' => [
            'can_invite' => $invite, 'can_add_directly' => $add,
            ...($invite || $add ? ['can_search_candidates' => true] : []),
            'requires_totp' => ($invite || $add) && $proof->requiresAuthenticator($actor),
        ]]);
    }

    public function candidates(Request $request): JsonResponse
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $actor = $this->actor($request);
        $direct = $this->members->availableFor($actor, $team->id);
        abort_unless($direct
            || (InvitationAvailability::availableFor($request) && $this->invitations->availableFor($actor, $team->id)), 403);
        $term = trim($request->validate(['q' => ['required', 'string', 'min:3', 'max:100']])['q']);
        abort_if(mb_strlen($term) < 3, 422);
        $prefix = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        $accounts = TeamAdmissionCandidates::query($team->id, $actor->id, requireVerified: $direct)
            ->where(fn ($query) => $query->whereRaw("LOWER(users.name) LIKE LOWER(?) ESCAPE '!'", [$prefix])
                ->orWhereRaw('LOWER(users.email) = LOWER(?)', [$term]))
            ->orderByRaw('LOWER(users.name)')->orderBy('users.id')->limit(8)->get(['id', 'name', 'email']);

        return response()->json(['data' => $accounts->map(static fn (User $account) => [
            'id' => $account->id, 'name' => $account->name, 'email_hint' => TeamAdmissionCandidates::emailHint($account->email),
        ])]);
    }

    public function add(WriteTeamAdmissionRequest $request): Response
    {
        $this->origin($request);
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $this->members->execute(
            $team->id, $this->actor($request)->id, $request->validated('email'),
            $request->validated('password'), $request->validated('totp_code'), TraceApiRequest::requestId($request),
            $request->validated('candidate_id'),
        );

        return response()->noContent();
    }

    public function invite(WriteTeamAdmissionRequest $request): Response
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);

        return $this->issue($request, $team->id);
    }

    public function inviteFromInstance(WriteTeamAdmissionRequest $request): Response
    {
        $teamId = PublicIds::teamKey($request->route('team'));
        abort_if($teamId === null, 404);

        return $this->issue($request, $teamId, true);
    }

    public function context(TeamInvitationProofRequest $request): JsonResponse
    {
        $this->invitationOrigin($request);

        return response()->json(['data' => $this->invitations->context($this->actor($request), $request->validated('token'))]);
    }

    public function accept(TeamInvitationProofRequest $request): Response
    {
        $this->invitationOrigin($request);
        $this->invitations->accept($this->actor($request)->id, $request->validated('token'), TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    public function decline(TeamInvitationProofRequest $request): Response
    {
        $this->invitationOrigin($request);
        $this->invitations->decline($this->actor($request)->id, $request->validated('token'), TraceApiRequest::requestId($request));

        return response()->noContent();
    }

    private function issue(WriteTeamAdmissionRequest $request, string $teamId, bool $instanceIssuer = false): Response
    {
        $this->invitationOrigin($request);
        abort_if($instanceIssuer && $request->validated('candidate_id') !== null, 422);
        $this->invitations->invite(
            $teamId, $this->actor($request)->id, $request->validated('email'), TraceApiRequest::requestId($request),
            $request->validated('password'), $request->validated('totp_code'), $instanceIssuer, $request->validated('candidate_id'),
        );

        return response()->noContent(202);
    }

    private function actor(Request $request): User
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        return $actor;
    }

    private function origin(Request $request): void
    {
        abort_unless($request->header('Origin') === $request->getSchemeAndHttpHost(), 403);
    }

    private function invitationOrigin(Request $request): void
    {
        abort_unless(InvitationAvailability::availableFor($request), 404);
        $this->origin($request);
    }
}

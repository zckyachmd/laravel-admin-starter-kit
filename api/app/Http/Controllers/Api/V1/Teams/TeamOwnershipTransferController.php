<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\ManageTeamLifecycle;
use App\Models\Team;
use App\Models\User;
use App\Rules\BcryptPasswordInput;
use App\Support\PublicIds;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class TeamOwnershipTransferController
{
    public function show(Request $request, ManageTeamLifecycle $teams): JsonResponse
    {
        [$team, $actor] = $this->context($request);

        return response()->json(['data' => $teams->ownershipTransfer($team, $actor)]);
    }

    public function store(Request $request, ManageTeamLifecycle $teams): JsonResponse
    {
        [$team, $actor] = $this->context($request);
        $data = $request->validate($this->proofRules() + [
            'recipient_id' => ['required', 'string', 'regex:/\A'.PublicIds::PATTERN.'\z/'],
            'confirmation' => ['required', 'string', 'max:120'],
        ]);
        try {
            $transfer = $teams->requestOwnershipTransfer($team, $actor, $data['recipient_id'], $data['confirmation'], $data['password'], $data['totp_code'] ?? null);
        } catch (DomainException) {
            abort(409);
        }

        return response()->json(['data' => $transfer], 201);
    }

    public function accept(Request $request, ManageTeamLifecycle $teams, string $team, string $transfer): Response
    {
        [$workspace, $actor] = $this->context($request);
        $data = $request->validate($this->proofRules());
        try {
            $teams->acceptOwnershipTransfer($workspace, $actor, $transfer, $data['password'], $data['totp_code'] ?? null);
        } catch (DomainException) {
            abort(409);
        }

        return response()->noContent();
    }

    private function context(Request $request): array
    {
        $team = $request->attributes->get(Team::class);
        $actor = $request->user('web');
        abort_unless($team instanceof Team && $actor instanceof User, 404);

        return [$team, $actor];
    }

    private function proofRules(): array
    {
        return ['password' => BcryptPasswordInput::rules(), 'totp_code' => ['nullable', 'string', 'regex:/\A[0-9]{6}\z/']];
    }
}

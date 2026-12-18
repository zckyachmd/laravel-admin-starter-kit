<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class ReviewTeamInvitations
{
    public function __construct(private TeamPermissions $permissions, private AuditLogWriter $audit) {}

    public function allowed(User $actor, string $team): bool
    {
        return config('auth.access.team_member_admission_allowed') === true
            && $this->permissions->allows($actor, $team, PermissionCatalog::INVITE_MEMBER);
    }

    public function listing(User $actor, string $team, ?string $status, int $page): array
    {
        abort_unless($this->allowed($actor, $team), 403);
        $query = $this->rows($team);
        $cutoff = now('UTC');
        if ($status === 'revoked') {
            $query->whereNotNull('invitations.revoked_at');
        } elseif ($status === 'accepted') {
            $query->whereNull('invitations.revoked_at')->whereNotNull('invitations.accepted_at');
        } elseif ($status === 'declined') {
            $query->whereNull('invitations.revoked_at')->whereNull('invitations.accepted_at')->whereNotNull('invitations.declined_at');
        } elseif ($status !== null) {
            $query->whereNull('invitations.revoked_at')->whereNull('invitations.accepted_at')->whereNull('invitations.declined_at')
                ->where('invitations.expires_at', $status === 'pending' ? '>' : '<=', $cutoff);
        }
        $paginator = $query->orderByDesc('invitations.id')->paginate(perPage: 25, page: $page);

        return [
            'data' => $paginator->getCollection()->map(fn (object $row) => $this->project($row))->values()->all(),
            'meta' => [
                'current_page' => $paginator->currentPage(), 'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(), 'total' => $paginator->total(),
            ],
        ];
    }

    public function revoke(string $actorId, string $teamId, string $invitation, string $reason): array
    {
        $reason = trim($reason);
        if ($reason === '' || mb_strlen($reason) > 500) {
            throw ValidationException::withMessages(['reason' => __('validation.required', ['attribute' => 'reason'])]);
        }

        return DB::transaction(function () use ($actorId, $teamId, $invitation, $reason): array {
            Team::query()->active()->lockForUpdate()->findOrFail($teamId);
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_unless($actor instanceof User && $this->allowed($actor, $teamId), 403);
            $row = DB::table('team_invitations')->where('team_id', $teamId)->where('admin_id', $invitation)->lockForUpdate()->first();
            abort_if($row === null, 404);
            abort_unless($this->status($row) === 'pending', 409);
            DB::table('team_invitations')->where('id', $row->id)->update([
                'revoked_at' => now('UTC'), 'revoked_by_user_id' => $actorId, 'revocation_reason' => $reason,
            ]);
            $this->audit->record(DB::connection(), $actorId, null, 'team_invitation_revoked', 'Team invitation revoked',
                properties: ['invitation_id' => $invitation], teamId: $teamId);

            return $this->project($this->rows($teamId)->where('invitations.admin_id', $invitation)->firstOrFail());
        }, attempts: 3);
    }

    private function rows(string $team): Builder
    {
        return DB::table('team_invitations as invitations')
            ->where('invitations.team_id', $team)->whereNotNull('invitations.admin_id')
            ->leftJoin('users as issuer', 'issuer.id', '=', 'invitations.issuer_id')
            ->leftJoin('users as revoker', 'revoker.id', '=', 'invitations.revoked_by_user_id')
            ->leftJoin('users as recipient', function ($join): void {
                $join->on('recipient.id', '=', 'invitations.in_app_recipient_id')->whereNotNull('recipient.email_verified_at');
            })
            ->select([
                'invitations.admin_id', 'invitations.created_at', 'invitations.expires_at', 'invitations.accepted_at',
                'invitations.declined_at', 'invitations.revoked_at', 'invitations.revocation_reason',
                'issuer.name as issuer_name', 'revoker.name as revoker_name', 'recipient.name as recipient_name',
            ]);
    }

    private function status(object $row): string
    {
        return match (true) {
            $row->revoked_at !== null => 'revoked',
            $row->accepted_at !== null => 'accepted',
            $row->declined_at !== null => 'declined',
            Carbon::parse($row->expires_at, 'UTC')->isPast() => 'expired',
            default => 'pending',
        };
    }

    private function project(object $row): array
    {
        $status = $this->status($row);

        return [
            'id' => $row->admin_id, 'status' => $status, 'can_revoke' => $status === 'pending',
            'issuer_name' => $row->issuer_name,
            // Legacy lookup uses a one-way mailbox digest. Declined recipients remain anonymous.
            'recipient_name' => $status === 'declined' ? null : $row->recipient_name,
            'issued_at' => $this->iso($row->created_at), 'expires_at' => $this->iso($row->expires_at),
            'revoked_at' => $this->iso($row->revoked_at),
            'revoked_by_name' => $row->revoker_name, 'revocation_reason' => $row->revocation_reason,
        ];
    }

    private function iso(?string $value): ?string
    {
        return $value === null ? null : Carbon::parse($value, 'UTC')->toISOString();
    }
}

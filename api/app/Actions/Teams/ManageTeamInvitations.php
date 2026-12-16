<?php

namespace App\Actions\Teams;

use App\Jobs\Auth\DeliverTeamInvitation;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\InvitationAvailability;
use App\Rules\AccountEmail;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;

final readonly class ManageTeamInvitations
{
    public function __construct(private TeamPermissions $permissions, private AuditLogWriter $audit) {}

    public function invite(int $teamId, int $actorId, #[SensitiveParameter] string $email, string $requestId): void
    {
        abort_unless(config('permission.teams') === true && InvitationAvailability::issuingEnabled(), 404);
        $validated = Validator::make(['email' => trim($email)], ['email' => AccountEmail::rules(limitFirst: true)])->validate();
        $email = strtolower($validated['email']);
        $origin = (string) config('app.url');
        abort_if(InvitationAvailability::preview()
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) !== 1, 404);
        $queue = $this->queueConnection();

        try {
            DB::transaction(function () use ($teamId, $actorId, $email, $requestId, $origin, $queue): void {
                Team::query()->active()->lockForUpdate()->findOrFail($teamId);
                $actor = User::query()->lockForUpdate()->find($actorId);
                abort_unless($actor instanceof User
                    && $this->permissions->allows($actor, $teamId, PermissionCatalog::INVITE_MEMBER), 403);

                // Check only the invitation owned by this team, never global identities or membership elsewhere.
                $recipient = $this->recipientDigest($email);
                $existing = DB::table('team_invitations')->where('team_id', $teamId)->where('recipient_digest', $recipient)->first();
                if ($existing !== null && Carbon::parse($existing->expires_at, 'UTC')->isFuture()) {
                    return;
                }
                $token = bin2hex(random_bytes(32));
                $values = [
                    'team_id' => $teamId,
                    'issuer_id' => $actorId,
                    'recipient_digest' => $recipient,
                    'token_digest' => hash('sha256', $token),
                    'origin_digest' => hash('sha256', $origin),
                    'expires_at' => now('UTC')->addMinutes(30),
                    'accepted_at' => null,
                ];
                $id = $existing === null
                    ? DB::table('team_invitations')->insertGetId($values)
                    : (int) $existing->id;
                if ($existing !== null) {
                    DB::table('team_invitations')->where('id', $id)->update($values);
                }

                // Audit, encrypted job, and invitation must all commit together.
                $this->audit->record(DB::connection(), $actorId, null, 'team_invitation_issued',
                    'Team invitation issued', properties: ['team_id' => $teamId, 'request_id' => $requestId]);
                DeliverTeamInvitation::dispatch($id, $email, $token)->onConnection($queue)
                    ->onQueue(DeliverTeamInvitation::QUEUE)->beforeCommit();
            }, attempts: 3);
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    public function accept(int $actorId, #[SensitiveParameter] string $token, string $requestId): void
    {
        abort_unless(config('permission.teams') === true && InvitationAvailability::enabled(), 404);
        if (preg_match('/\A[0-9a-f]{64}\z/', $token) !== 1) {
            $this->invalid();
        }
        $digest = hash('sha256', $token);

        try {
            $found = DB::table('team_invitations')->where('token_digest', $digest)->value('team_id');
            if ($found === null) {
                $this->invalid();
            }

            DB::transaction(function () use ($found, $actorId, $digest, $requestId): void {
                $team = Team::query()->active()->lockForUpdate()->find($found);
                $actor = User::query()->lockForUpdate()->find($actorId);
                $entry = DB::table('team_invitations')->where('team_id', $found)->where('token_digest', $digest)->lockForUpdate()->first();
                if ($team === null || ! $actor instanceof User || $actor->is_disabled || $actor->requires_setup
                    || $actor->email_verified_at === null || ! $this->usable($entry)
                    || ! hash_equals($entry->recipient_digest, $this->recipientDigest($actor->email))) {
                    $this->invalid();
                }

                $inserted = DB::table('team_memberships')->insertOrIgnore(['team_id' => $team->id, 'user_id' => $actor->id]);
                DB::table('team_invitations')->where('id', $entry->id)->update(['accepted_at' => now('UTC')]);
                if ($inserted === 1) {
                    $this->audit->record(DB::connection(), $actor->id, $actor->id, 'team_invitation_accepted',
                        'Team invitation accepted', properties: ['team_id' => $team->id, 'request_id' => $requestId]);
                }
            }, attempts: 3);
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    public function deliveryOrigin(int $invitationId, #[SensitiveParameter] string $email, #[SensitiveParameter] string $token): ?string
    {
        if (config('permission.teams') !== true || ! InvitationAvailability::issuingEnabled()) {
            return null;
        }
        $entry = DB::table('team_invitations')->where('id', $invitationId)->where('token_digest', hash('sha256', $token))->first();
        if (! $this->usable($entry) || ! hash_equals($entry->recipient_digest, $this->recipientDigest($email))) {
            return null;
        }

        return (string) config('app.url');
    }

    /** @phpstan-assert-if-true \stdClass $entry */
    private function usable(?\stdClass $entry): bool
    {
        if ($entry === null || $entry->issuer_id === null || $entry->accepted_at !== null
            || ! hash_equals($entry->origin_digest, hash('sha256', (string) config('app.url')))
            || ! Carbon::parse($entry->expires_at, 'UTC')->isFuture()) {
            return false;
        }
        $issuer = User::query()->find($entry->issuer_id);

        return $issuer instanceof User && $this->permissions->allows($issuer, (int) $entry->team_id, PermissionCatalog::INVITE_MEMBER);
    }

    private function recipientDigest(#[SensitiveParameter] string $email): string
    {
        return hash_hmac('sha256', strtolower(trim($email)), (string) config('app.key'));
    }

    private function queueConnection(): string
    {
        $name = config('queue.default');
        $config = is_string($name) ? config('queue.connections.'.$name) : null;
        abort_unless(is_string($name) && is_array($config) && ($config['driver'] ?? null) === 'database'
            && ($config['connection'] ?? DB::getDefaultConnection()) === DB::getDefaultConnection()
            && (int) ($config['retry_after'] ?? 0) > DeliverTeamInvitation::TIMEOUT, 503, __('invitations.unavailable'));

        return $name;
    }

    private function invalid(): never
    {
        throw ValidationException::withMessages(['token' => __('invitations.invalid')]);
    }
}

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
    private const int MAX_RECIPIENTS = 25;

    public function __construct(private TeamPermissions $permissions, private AuditLogWriter $audit) {}

    /** @param list<array{line: int, data: ?array{name: string, email: string}, errors: list<string>}> $rows
     * @return array{batch_id: int, submitted: int, rejected: int}
     */
    public function import(int $teamId, int $actorId, #[SensitiveParameter] array $rows): array
    {
        $emails = [];
        $rejected = 0;
        foreach ($rows as $row) {
            if ($row['data'] === null) {
                $rejected++;
            } else {
                $emails[] = $row['data']['email'];
            }
        }

        return $this->submit($teamId, $actorId, $emails, $rejected, true);
    }

    public function invite(int $teamId, int $actorId, #[SensitiveParameter] string $email): void
    {
        $validated = Validator::make(['email' => trim($email)], ['email' => AccountEmail::rules(limitFirst: true)])->validate();
        $this->submit($teamId, $actorId, [$validated['email']], 0, false);
    }

    /** @return list<array{id: int, submitted: int, rejected: int, created_at: string}> */
    public function importHistory(int $teamId, int $actorId): array
    {
        $actor = User::query()->find($actorId);
        abort_unless($actor instanceof User && $this->permissions->allows($actor, $teamId, PermissionCatalog::IMPORT_USERS), 403);

        return DB::table('team_user_import_runs')->where('team_id', $teamId)
            ->orderByDesc('id')->limit(25)->get(['id', 'submitted', 'rejected', 'created_at'])
            ->map(static fn ($row): array => [
                'id' => (int) $row->id,
                'submitted' => (int) $row->submitted,
                'rejected' => (int) $row->rejected,
                'created_at' => Carbon::parse($row->created_at, 'UTC')->toISOString(),
            ])->all();
    }

    /** @param list<string> $emails
     * @return array{batch_id: int, submitted: int, rejected: int}
     */
    private function submit(int $teamId, int $actorId, #[SensitiveParameter] array $emails, int $rejected, bool $import): array
    {
        abort_unless(InvitationAvailability::issuingEnabled(), 404);
        if (count($emails) > self::MAX_RECIPIENTS) {
            throw ValidationException::withMessages(['file' => __('users.import_too_many_candidates', ['limit' => self::MAX_RECIPIENTS])]);
        }
        $origin = (string) config('app.url');
        abort_if(InvitationAvailability::preview()
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) !== 1, 404);
        $queue = $this->queueConnection();

        try {
            return DB::transaction(function () use ($teamId, $actorId, $emails, $rejected, $import, $origin, $queue): array {
                $team = Team::query()->active()->lockForUpdate()->findOrFail($teamId);
                $actor = User::query()->lockForUpdate()->find($actorId);
                abort_unless($actor instanceof User
                    && $this->permissions->allows($actor, $teamId, PermissionCatalog::INVITE_MEMBER)
                    && (! $import || $this->permissions->allows($actor, $teamId, PermissionCatalog::IMPORT_USERS)), 403);
                $counts = ['submitted' => count($emails), 'rejected' => $rejected];
                $batchId = $import ? DB::table('team_user_import_runs')->insertGetId([
                    'team_id' => $teamId, 'actor_id' => $actorId, 'created_at' => now('UTC'), ...$counts,
                ]) : 0;
                foreach ($emails as $email) {
                    $email = strtolower(trim($email));
                    $recipient = $this->recipientDigest($email);
                    $existing = DB::table('team_invitations')->where('team_id', $teamId)->where('recipient_digest', $recipient)->first();
                    if ($existing !== null && Carbon::parse($existing->expires_at, 'UTC')->isFuture()) {
                        continue;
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

                    // The encrypted job and its invitation commit together on the same DB connection.
                    DeliverTeamInvitation::dispatch($id, $email, $token)->onConnection($queue)
                        ->onQueue(DeliverTeamInvitation::QUEUE)->beforeCommit();
                }

                return ['batch_id' => $batchId, ...$counts];
            }, attempts: 3);
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    public function accept(int $actorId, #[SensitiveParameter] string $token, string $requestId): void
    {
        abort_unless(InvitationAvailability::enabled(), 404);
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
        if (! InvitationAvailability::issuingEnabled()) {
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

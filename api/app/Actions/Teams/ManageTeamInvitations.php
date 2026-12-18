<?php

namespace App\Actions\Teams;

use App\Actions\Settings\SyncSettingsCatalog;
use App\Jobs\Auth\DeliverTeamInvitation;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Settings\InstanceSettings;
use App\Rules\AccountEmail;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;

final readonly class ManageTeamInvitations
{
    public function __construct(
        private TeamPermissions $permissions,
        private PortalPermissions $instancePermissions,
        private SensitiveActionProof $proof,
        private AuditLogWriter $audit,
        private SyncSettingsCatalog $sync,
    ) {}

    public function availableFor(User $actor, string $teamId): bool
    {
        return $this->enabled() && ! InstanceSettings::values()['team_direct_add']
            && $this->canIssue($actor, $teamId, false);
    }

    public function enabled(): bool
    {
        return $this->available() && InvitationAvailability::enabled() && InstanceSettings::values()['team_invitations'];
    }

    public function invite(
        string $teamId,
        string $actorId,
        #[SensitiveParameter] ?string $email,
        string $requestId,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
        bool $instanceIssuer = false,
        ?string $candidateId = null,
    ): void {
        abort_unless($this->enabled() && ! InstanceSettings::values()['team_direct_add'], 404);
        abort_if($candidateId !== null && $instanceIssuer, 422);
        if ($candidateId === null) {
            $validated = Validator::make(['email' => trim($email ?? '')], ['email' => AccountEmail::rules(limitFirst: true)])->validate();
            $email = strtolower($validated['email']);
        }
        $origin = (string) config('app.url');
        abort_if(InvitationAvailability::preview()
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) !== 1, 404);
        $queue = $this->queueConnection();

        try {
            DB::transaction(function () use ($teamId, $actorId, $email, $requestId, $origin, $queue, $password, $code, $instanceIssuer, $candidateId): void {
                Team::query()->active()->lockForUpdate()->findOrFail($teamId);
                $accounts = User::query()->whereKey($candidateId === null ? [$actorId] : [$actorId, $candidateId])
                    ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
                $actor = $accounts->get($actorId);
                $this->ensureEnabledForWrite(issuing: true);
                abort_unless($actor instanceof User && $this->canIssue($actor, $teamId, $instanceIssuer), 403);
                $this->proof->verify($actor, $password, $code);

                if ($candidateId !== null) {
                    $candidate = $accounts->get($candidateId);
                    abort_unless($candidate instanceof User
                        && TeamAdmissionCandidates::query($teamId, $actorId, requireVerified: false)->whereKey($candidateId)->exists(), 404);
                    $email = strtolower($candidate->email);
                }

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
                    'declined_at' => null,
                    'issued_by_instance' => $instanceIssuer,
                ];
                $id = $existing === null
                    ? DB::table('team_invitations')->insertGetId($values)
                    : (int) $existing->id;
                if ($existing !== null) {
                    DB::table('team_invitations')->where('id', $id)->update($values);
                }

                // Audit, encrypted job, and invitation must all commit together.
                $this->audit->record(DB::connection(), $actorId, null, 'team_invitation_issued',
                    'Team invitation issued', properties: ['request_id' => $requestId, 'issuer_scope' => $instanceIssuer ? 'instance' : 'team'], teamId: $teamId);
                DeliverTeamInvitation::dispatch($id, $email, $token, $requestId)->onConnection($queue)
                    ->onQueue(DeliverTeamInvitation::QUEUE)->beforeCommit();
            }, attempts: 3);
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    /** @return array{team_name: string, expires_at: string} */
    public function context(User $actor, #[SensitiveParameter] string $token): array
    {
        $digest = $this->tokenDigest($token);
        $entry = DB::table('team_invitations')->where('token_digest', $digest)->first();
        if (! $this->usable($entry) || ! $this->matchesRecipient($actor, $entry->recipient_digest)) {
            $this->invalid();
        }
        $team = Team::query()->active()->find($entry->team_id);
        if ($team === null) {
            $this->invalid();
        }

        return ['team_name' => $team->name, 'expires_at' => Carbon::parse($entry->expires_at, 'UTC')->toISOString()];
    }

    public function accept(string $actorId, #[SensitiveParameter] string $token, string $requestId): void
    {
        $this->decide($actorId, $token, $requestId, true);
    }

    public function decline(string $actorId, #[SensitiveParameter] string $token, string $requestId): void
    {
        $this->decide($actorId, $token, $requestId, false);
    }

    private function decide(string $actorId, #[SensitiveParameter] string $token, string $requestId, bool $accept): void
    {
        $digest = $this->tokenDigest($token);

        try {
            $found = DB::table('team_invitations')->where('token_digest', $digest)->value('team_id');
            if ($found === null) {
                $this->invalid();
            }

            DB::transaction(function () use ($found, $actorId, $digest, $requestId, $accept): void {
                $team = Team::query()->active()->lockForUpdate()->find($found);
                $actor = User::query()->lockForUpdate()->find($actorId);
                $this->ensureEnabledForWrite();
                $entry = DB::table('team_invitations')->where('team_id', $found)->where('token_digest', $digest)->lockForUpdate()->first();
                if ($team === null || ! $actor instanceof User || ! $this->usable($entry)
                    || ! $this->matchesRecipient($actor, $entry->recipient_digest)) {
                    $this->invalid();
                }

                if ($accept) {
                    AddTeamMember::attach($team->id, $actor);
                }
                $timestamp = $accept ? 'accepted_at' : 'declined_at';
                DB::table('team_invitations')->where('id', $entry->id)->update([$timestamp => now('UTC')]);
                $this->audit->record(DB::connection(), $accept ? $actor->id : null, $accept ? $actor->id : null,
                    $accept ? 'team_invitation_accepted' : 'team_invitation_declined',
                    $accept ? 'Team invitation accepted' : 'Team invitation declined',
                    properties: ['request_id' => $requestId], teamId: $team->id);
            }, attempts: 3);
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    private function tokenDigest(#[SensitiveParameter] string $token): string
    {
        abort_unless($this->enabled(), 404);
        if (preg_match('/\A[0-9a-f]{64}\z/', $token) !== 1) {
            $this->invalid();
        }

        return hash('sha256', $token);
    }

    private function matchesRecipient(User $actor, string $digest): bool
    {
        // The recipient proves control by presenting the emailed token from the matching signed-in account.
        // This does not mark their account email verified for any other feature.
        return ! $actor->is_disabled && ! $actor->requires_setup
            && hash_equals($digest, $this->recipientDigest($actor->email));
    }

    public function deliveryOrigin(int $invitationId, #[SensitiveParameter] string $email, #[SensitiveParameter] string $token): ?string
    {
        if (! $this->enabled()) {
            return null;
        }
        $entry = DB::table('team_invitations')->where('id', $invitationId)->where('token_digest', hash('sha256', $token))->first();
        if (! $this->usable($entry) || ! hash_equals($entry->recipient_digest, $this->recipientDigest($email))) {
            return null;
        }

        $recipient = User::query()->whereRaw('LOWER(email) = ?', [strtolower($email)])->first();
        if (! $recipient instanceof User || ! $this->matchesRecipient($recipient, $entry->recipient_digest)) {
            return null;
        }

        return InstanceSettings::values()['team_invitations'] ? (string) config('app.url') : null;
    }

    /** @phpstan-assert-if-true \stdClass $entry */
    private function usable(?\stdClass $entry): bool
    {
        if ($entry === null || $entry->issuer_id === null || $entry->accepted_at !== null || $entry->declined_at !== null
            || ! hash_equals($entry->origin_digest, hash('sha256', (string) config('app.url')))
            || ! Carbon::parse($entry->expires_at, 'UTC')->isFuture()) {
            return false;
        }
        $issuer = User::query()->find($entry->issuer_id);

        return $issuer instanceof User && $this->canIssue($issuer, (string) $entry->team_id, (bool) $entry->issued_by_instance);
    }

    private function canIssue(User $issuer, string $teamId, bool $instanceIssuer): bool
    {
        return $instanceIssuer
            ? $this->instancePermissions->allows($issuer, PermissionCatalog::INVITE_MEMBER)
                && Team::query()->active()->whereKey($teamId)->exists()
            : $this->permissions->allows($issuer, $teamId, PermissionCatalog::INVITE_MEMBER);
    }

    private function ensureEnabledForWrite(bool $issuing = false): void
    {
        // Serialize a concurrent Settings toggle and a mutation on the same stored row.
        $keys = $issuing ? ['team_invitations', 'team_direct_add'] : ['team_invitations'];
        $setting = InstanceSettings::lockValues($keys);
        if (count($setting) !== count($keys)) {
            ($this->sync)();
            $setting = InstanceSettings::lockValues($keys);
        }

        abort_unless(($setting['team_invitations'] ?? false) === true
            && (! $issuing || ($setting['team_direct_add'] ?? true) === false), 404);
    }

    private function available(): bool
    {
        return config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true
            && config('auth.access.team_member_admission_allowed') === true;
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

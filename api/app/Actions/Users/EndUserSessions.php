<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Auth\SessionActivity;
use App\Platform\Auth\SessionInvalidation;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;
use SensitiveParameter;

final readonly class EndUserSessions
{
    public const string AUDIT_EVENT = 'user_sessions_ended';

    public const int REASON_LIMIT = 500;

    public const string REASON_PATTERN = '/\A(?:[^\p{Cc}\p{Cf}]|[\t\r\n])*\z/u';

    public function __construct(
        private PortalPermissions $permissions,
        private SensitiveActionProof $proof,
        private AuditLogWriter $audit,
    ) {}

    /** @return array{can_end_all: bool, requires_totp: bool, active_sessions: int|null}|null */
    public function capability(User $actor, User $target): ?array
    {
        if (! $actor->can(PermissionCatalog::END_USER_SESSIONS)) {
            return null;
        }

        $requiresTotp = $this->proof->requiresAuthenticator($actor);
        $allowed = $this->eligible($actor, $target) && $this->available($actor, $requiresTotp);

        return [
            'can_end_all' => $allowed,
            'requires_totp' => $allowed && $requiresTotp,
            'active_sessions' => $allowed ? SessionActivity::active(
                $target->getConnection()->table(config('session.table'))->where('user_id', $target->getKey()),
            )->count() : null,
        ];
    }

    public function handle(
        int $actorId,
        int $targetId,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $totp,
        ?string $reason,
        string $requestId,
    ): int {
        $connection = (new User)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $targetId, $password, $totp, $reason, $requestId): int {
            $users = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $users->get($actorId);
            abort_unless($actor?->can(PermissionCatalog::END_USER_SESSIONS), 403);
            $target = $users->get($targetId);
            abort_if($target === null, 404);
            abort_unless($this->eligible($actor, $target), 409);
            abort_unless($this->available($actor, $this->proof->requiresAuthenticator($actor)), 503);
            $this->proof->verify($actor, $password, $totp);

            // Clear legacy recaller tokens only; ordinary sign-in credentials stay intact.
            if ($target->getRememberToken() !== null) {
                $target->setRememberToken(null);
                abort_unless($target->save(), 500);
            }
            $ended = SessionInvalidation::delete($connection->table(config('session.table'))->where('user_id', $targetId));
            $note = self::publishableReason($reason);
            $this->audit->record($connection, $actorId, $targetId, self::AUDIT_EVENT, 'User sessions ended', properties: [
                'request_id' => $requestId, 'sessions_ended' => $ended,
                ...($note === null ? [] : ['reason' => $note]),
            ]);

            return $ended;
        }, attempts: 3);
    }

    public static function publishableReason(mixed $reason): ?string
    {
        if (! is_string($reason) || preg_match(self::REASON_PATTERN, $reason) !== 1) {
            return null;
        }

        $reason = trim($reason);

        return mb_strlen($reason) <= self::REASON_LIMIT && preg_match('/\S/u', $reason) === 1 ? $reason : null;
    }

    private function eligible(User $actor, User $target): bool
    {
        return ! $target->is($actor) && ! $target->is_admin && ! $target->is_disabled && ! $target->requires_setup
            && ! $this->permissions->hasPlatformRole($target);
    }

    private function available(User $actor, bool $requiresTotp): bool
    {
        $database = $actor->getConnection()->getName();

        return config('app.debug') === false
            && (app()->environment('local', 'testing') || config('session.secure') === true)
            && config('session.driver') === 'database'
            && (config('session.connection') ?? config('database.default')) === $database
            && Session::getHandler() instanceof DatabaseSessionHandler
            && (! $requiresTotp || (is_string($actor->two_factor_secret) && $actor->two_factor_secret !== ''
                && $actor->two_factor_confirmed_at !== null && config('cache.default') === 'database'
                && config('cache.stores.database.driver') === 'database'
                && (config('cache.stores.database.connection') ?? config('database.default')) === $database));
    }
}

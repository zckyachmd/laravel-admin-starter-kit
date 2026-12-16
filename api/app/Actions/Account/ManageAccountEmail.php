<?php

namespace App\Actions\Account;

use App\Jobs\Auth\DeliverAccountEmailVerification;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Queue\DatabaseQueue;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use SensitiveParameter;
use Throwable;

final class ManageAccountEmail
{
    /** @return array{email: string, status: 'verified'|'unverified'|'pending', pending_email: ?string, pending_expired: bool} */
    public function status(User $user): array
    {
        $pending = $this->pending($user->id)->first();
        $valid = $pending !== null && hash_equals($pending->identity_version, $this->version($user));

        $expired = $valid && ! Carbon::parse($pending->expires_at, 'UTC')->greaterThan(now('UTC'))
            && ! $this->delivery($user->id)->where('expires_at', '>', now('UTC'))->exists();

        return [
            'email' => $user->email,
            'status' => $valid ? 'pending' : ($user->email_verified_at === null ? 'unverified' : 'verified'),
            'pending_email' => $valid ? $pending->email : null,
            'pending_expired' => $expired,
        ];
    }

    public function request(User $user, string $requestId, #[SensitiveParameter] string $email, #[SensitiveParameter] string $password): void
    {
        $this->enqueue($user->id, $requestId, $email, $password);
    }

    public function resend(User $user, string $requestId): void
    {
        $this->enqueue($user->id, $requestId);
    }

    public function startRegistration(User $user, string $requestId): void
    {
        $this->enqueue($user->id, $requestId, initial: true);
    }

    public function resendRegistration(User $user, string $requestId): void
    {
        $this->enqueue($user->id, $requestId, initial: true, resendInitial: true);
    }

    public function hasPendingInitialVerification(User $user): bool
    {
        return $this->initialVerification($user) && $this->pending($user->id)
            ->where('email', $user->email)->exists();
    }

    private function enqueue(int $userId, string $requestId, #[SensitiveParameter] ?string $email = null, #[SensitiveParameter] ?string $password = null, bool $initial = false, bool $resendInitial = false): void
    {
        $connection = AccountEmailAvailability::queueConnection();
        abort_if($connection === null, 503);
        $queue = Queue::connection($connection);
        abort_unless($queue instanceof DatabaseQueue && $queue->getDatabase() === DB::connection(), 503);
        $token = bin2hex(random_bytes(32));
        $digest = hash('sha256', $token);
        $expiresAt = now('UTC')->addMinutes(30);

        try {
            DB::transaction(function () use ($userId, $email, $password, $digest, $expiresAt, $connection, $token, $requestId, $initial, $resendInitial): void {
                $user = $this->lockEditableAccount($userId, $initial);
                $current = $this->pending($userId)->lockForUpdate()->first();
                $version = $this->version($user);
                $sameIdentity = $current !== null && hash_equals($current->identity_version, $version);

                abort_if($resendInitial && ($current?->email !== $user->email), 404);

                if ($email !== null) {
                    abort_unless($password !== null && Hash::check($password, $user->password), 422);
                } else {
                    $email = $sameIdentity ? $current->email : $user->email;
                    abort_if($email === $user->email && $user->email_verified_at !== null, 409);
                }

                $this->ensureAvailable($userId, $email);
                if (! $sameIdentity || $current->email !== $email) {
                    DB::table('account_email_verifications')->updateOrInsert(['user_id' => $userId], [
                        'email' => $email, 'digest' => $digest, 'identity_version' => $version, 'expires_at' => $expiresAt,
                    ]);
                }
                DB::table('account_email_verification_deliveries')->updateOrInsert(['user_id' => $userId], [
                    'digest' => $digest, 'expires_at' => $expiresAt,
                ]);

                try {
                    // Encrypted and written through the same open DB transaction, never a post-commit dispatch.
                    Bus::dispatch((new DeliverAccountEmailVerification($userId, $token, config('app.url'), $requestId, $initial))
                        ->onConnection($connection)->onQueue(DeliverAccountEmailVerification::QUEUE)->beforeCommit());
                } catch (Throwable) {
                    abort(503);
                }
            }, attempts: 3);
        } catch (QueryException) {
            abort(503);
        }
    }

    public function deliveryRecipient(int $userId, string $digest): ?string
    {
        return DB::transaction(function () use ($userId, $digest): ?string {
            $user = User::query()->lockForUpdate()->find($userId);
            $candidate = $this->delivery($userId)->first();
            $pending = $this->pending($userId)->first();

            if ($user === null || $pending === null || (! $this->editable($user)
                    && ! ($this->initialVerification($user) && $pending->email === $user->email))
                || ! hash_equals($pending->identity_version, $this->version($user))
                || ! $this->proofMatches($candidate, $digest)
                || User::query()->where('email', $pending->email)->whereKeyNot($userId)->exists()) {
                return null;
            }

            return $pending->email;
        }, attempts: 3);
    }

    public function finishDelivery(int $userId, string $digest, bool $accepted): void
    {
        DB::transaction(function () use ($userId, $digest, $accepted): void {
            $user = User::query()->lockForUpdate()->find($userId);
            $candidate = $this->delivery($userId)->where('digest', $digest)->first();
            if ($user === null || $candidate === null) {
                return;
            }

            if ($accepted) {
                $this->pending($userId)->where('identity_version', $this->version($user))->update([
                    'digest' => $digest, 'expires_at' => $candidate->expires_at,
                ]);
            }
            $this->delivery($userId)->where('digest', $digest)->delete();
        }, attempts: 3);
    }

    public function confirm(User $actor, #[SensitiveParameter] string $token, bool $initial = false): void
    {
        try {
            DB::transaction(function () use ($actor, $token, $initial): void {
                $user = $this->lockEditableAccount($actor->id, $initial);
                $pending = $this->pending($user->id)->lockForUpdate()->first();
                $digest = hash('sha256', $token);
                abort_if($initial && $pending?->email !== $user->email, 422);
                abort_unless($pending !== null && hash_equals($pending->identity_version, $this->version($user))
                    && ($this->proofMatches($pending, $digest) || $this->proofMatches($this->delivery($user->id)->first(), $digest)), 422);

                if ($pending->email !== $user->email) {
                    // A reset token requested before the switch must not authorize either mailbox afterwards.
                    DB::table(config('auth.passwords.users.table'))->whereIn('email', [$user->email, $pending->email])->delete();
                    $user->email = $pending->email;
                }
                $user->email_verified_at = now('UTC');
                abort_unless($user->save(), 500);
                $this->pending($user->id)->delete();
            }, attempts: 3);
        } catch (UniqueConstraintViolationException) {
            // Users.email remains the final uniqueness authority if another account claimed the address.
            abort(409);
        } catch (QueryException) {
            abort(503);
        }
    }

    private function lockEditableAccount(int $userId, bool $initial = false): User
    {
        $user = User::query()->lockForUpdate()->findOrFail($userId);
        abort_unless($initial ? $this->initialVerification($user) : $this->editable($user), 403);

        return $user;
    }

    private function initialVerification(User $user): bool
    {
        return ! $user->is_disabled && ! $user->requires_setup && $user->email_verified_at === null;
    }

    private function editable(User $user): bool
    {
        return ! $user->is_disabled && ! $user->requires_setup && $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT);
    }

    private function proofMatches(?object $proof, string $digest): bool
    {
        return $proof !== null && hash_equals($proof->digest, $digest)
            && Carbon::parse($proof->expires_at, 'UTC')->greaterThan(now('UTC'));
    }

    private function delivery(int $userId): Builder
    {
        return DB::table('account_email_verification_deliveries')->where('user_id', $userId);
    }

    private function ensureAvailable(int $userId, #[SensitiveParameter] string $email): void
    {
        // Do not include address-existence detail or the address itself in failures.
        abort_if(User::query()->where('email', $email)->whereKeyNot($userId)->exists(), 409);
    }

    private function pending(int $userId): Builder
    {
        return DB::table('account_email_verifications')->where('user_id', $userId);
    }

    private function version(User $user): string
    {
        return hash('sha256', $user->email."\0".$user->password);
    }
}

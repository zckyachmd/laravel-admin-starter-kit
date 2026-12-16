<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Mail\Message;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;
use Throwable;

final class ManageAccountEmail
{
    /** @return array{email: string, status: 'verified'|'unverified'|'pending', pending_email: ?string, pending_expired: bool} */
    public function status(User $user): array
    {
        $pending = $this->pending($user->id)->first();
        $valid = $pending !== null && hash_equals($pending->identity_version, $this->version($user));

        return [
            'email' => $user->email,
            'status' => $valid ? 'pending' : ($user->email_verified_at === null ? 'unverified' : 'verified'),
            'pending_email' => $valid ? $pending->email : null,
            'pending_expired' => $valid && ! Carbon::parse($pending->expires_at, 'UTC')->greaterThan(now('UTC')),
        ];
    }

    public function request(User $user, string $mailer, #[SensitiveParameter] string $email, #[SensitiveParameter] string $password): void
    {
        $this->send($user->id, $mailer, $email, $password);
    }

    public function resend(User $user, string $mailer): void
    {
        $this->send($user->id, $mailer);
    }

    private function send(int $userId, string $mailer, #[SensitiveParameter] ?string $email = null, #[SensitiveParameter] ?string $password = null): void
    {
        $token = bin2hex(random_bytes(32));
        $digest = hash('sha256', $token);
        try {
            [$destination, $version, $previousDigest] = DB::transaction(function () use ($userId, $email, $password): array {
                $user = $this->lockEditableAccount($userId);
                $current = $this->pending($userId)->lockForUpdate()->first();
                $version = $this->version($user);

                if ($email !== null) {
                    abort_unless($password !== null && Hash::check($password, $user->password), 422);
                } else {
                    $email = $current !== null && hash_equals($current->identity_version, $version) ? $current->email : $user->email;
                    abort_if($email === $user->email && $user->email_verified_at !== null, 409);
                }

                $this->ensureAvailable($userId, $email);

                return [$email, $version, $current?->digest];
            }, attempts: 3);
        } catch (QueryException) {
            abort(503);
        }

        $link = config('app.url').PortalPaths::path('account').'?section=profile#verify-email='.$token;
        try {
            $sent = Mail::mailer($mailer)->raw('Open this link to confirm your account email: '.$link,
                fn (Message $message) => $message->to($destination)->subject('Verify your account email'));
        } catch (Throwable) {
            // Provider exceptions may include recipient addresses or their headers. Never report the raw exception.
            abort(503);
        }
        abort_if($sent === null, 503);

        try {
            DB::transaction(function () use ($userId, $destination, $version, $previousDigest, $digest): void {
                $user = $this->lockEditableAccount($userId);
                $current = $this->pending($userId)->lockForUpdate()->value('digest');
                // While SMTP was in flight, another request may have replaced or consumed the previous proof.
                abort_unless(hash_equals($version, $this->version($user)) && $current === $previousDigest, 409);
                $this->ensureAvailable($userId, $destination);
                DB::table('account_email_verifications')->updateOrInsert(['user_id' => $userId], [
                    'email' => $destination, 'digest' => $digest, 'identity_version' => $version,
                    'expires_at' => now('UTC')->addMinutes(30),
                ]);
            }, attempts: 3);
        } catch (QueryException) {
            abort(503);
        }
    }

    public function confirm(User $actor, #[SensitiveParameter] string $token): void
    {
        try {
            DB::transaction(function () use ($actor, $token): void {
                $user = $this->lockEditableAccount($actor->id);
                $pending = $this->pending($user->id)->lockForUpdate()->first();
                abort_unless($pending !== null && hash_equals($pending->digest, hash('sha256', $token))
                    && hash_equals($pending->identity_version, $this->version($user))
                    && Carbon::parse($pending->expires_at, 'UTC')->greaterThan(now('UTC')), 422);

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

    private function lockEditableAccount(int $userId): User
    {
        $user = User::query()->lockForUpdate()->findOrFail($userId);
        abort_if($user->is_disabled || $user->requires_setup || ! $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT), 403);

        return $user;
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

<?php

namespace App\Actions\Auth;

use App\Http\Middleware\RequireInvitationContext;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;
use Throwable;

final class MemberInvitations
{
    private const MINUTES_VALID = 30;

    public function __construct(private readonly AuditLogWriter $auditLog) {}

    /** @return array{expires_at: string, url?: string, delivery?: string} */
    public function issue(int $actorId, int $userId, string $channel, SendMemberInvitation $send): array
    {
        abort_unless(RequireInvitationContext::issuingEnabled(), 404);
        abort_if($channel === 'email' && ! RequireInvitationContext::preview()
            && RequireInvitationContext::deliveryMailer() === null, 503, __('invitations.unavailable'));
        $connection = (new User)->getConnection();
        $token = bin2hex(random_bytes(32));
        $digest = hash('sha256', $token);
        $expires = now('UTC')->addMinutes(self::MINUTES_VALID);

        try {
            $email = $connection->transaction(function () use ($connection, $actorId, $userId, $channel, $digest, $expires): string {
                $actor = User::query()->lockForUpdate()->find($actorId);
                abort_unless($actor?->can(PermissionCatalog::INVITE_MEMBER), 403);
                $target = User::query()->lockForUpdate()->findOrFail($userId);
                abort_unless($this->isPendingMember($target), 409, __('invitations.not_pending'));

                $connection->table('member_invitations')->updateOrInsert(['user_id' => $target->id], [
                    'token_digest' => $digest,
                    'email_digest' => $this->emailDigest($target),
                    'expires_at' => $expires,
                ]);
                $this->audit($connection, $target->id, $actor->id, 'issued', $channel);

                return $target->email;
            });
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }

        $url = config('app.url').PortalPaths::path('accept-invitation').'#token='.$token;
        $result = ['expires_at' => $expires->toISOString()];
        if ($channel === 'link') {
            return $result + ['url' => $url];
        }

        try {
            return $result + ['delivery' => $send->handle($email, $url)];
        } catch (Throwable) {
            try {
                $connection->transaction(function () use ($connection, $userId, $actorId, $digest): void {
                    User::query()->lockForUpdate()->find($userId);
                    $connection->table('member_invitations')->where('user_id', $userId)->where('token_digest', $digest)->delete();
                    $this->audit($connection, $userId, $actorId, 'failed', 'email');
                });
            } catch (QueryException) {
                abort(503, __('invitations.unavailable'));
            }

            abort(503, __('invitations.unavailable'));
        }
    }

    public function accept(#[SensitiveParameter] string $token, #[SensitiveParameter] string $password): void
    {
        abort_unless(RequireInvitationContext::enabled(), 404);
        $connection = (new User)->getConnection();
        $digest = hash('sha256', $token);

        try {
            $userId = $connection->table('member_invitations')->where('token_digest', $digest)->value('user_id');
            if ($userId === null) {
                throw ValidationException::withMessages(['token' => __('invitations.invalid')]);
            }

            $connection->transaction(function () use ($connection, $digest, $userId, $password): void {
                $target = User::query()->lockForUpdate()->find($userId);
                $invitation = $connection->table('member_invitations')
                    ->where('user_id', $userId)->where('token_digest', $digest)->lockForUpdate()->first();

                if ($target === null || ! $this->isPendingMember($target) || $invitation === null
                    || ! hash_equals($invitation->email_digest, $this->emailDigest($target))
                    || ! Carbon::parse($invitation->expires_at, 'UTC')->isAfter(now('UTC'))) {
                    throw ValidationException::withMessages(['token' => __('invitations.invalid')]);
                }

                $target->password = Hash::make($password);
                $target->requires_setup = false;
                $target->is_disabled = false;
                $target->setRememberToken(null);
                abort_unless($target->save(), 503, __('invitations.unavailable'));

                $connection->table('member_invitations')->where('user_id', $target->id)->delete();
                $this->audit($connection, $target->id, null, 'accepted');
            });
        } catch (QueryException) {
            abort(503, __('invitations.unavailable'));
        }
    }

    private function isPendingMember(User $user): bool
    {
        return ! $user->is_admin && $user->is_disabled && $user->requires_setup
            && (! RequireInvitationContext::preview() || str_ends_with(strtolower($user->email), '@example.test'));
    }

    private function emailDigest(User $user): string
    {
        return hash_hmac('sha256', $user->email, config('app.key'));
    }

    private function audit(Connection $connection, int $userId, ?int $actorId, string $action, ?string $channel = null): void
    {
        $this->auditLog->record(
            $connection, $actorId, $userId, 'member_invitation.'.$action,
            match ($action) {
                'issued' => 'Member invitation issued',
                'failed' => 'Member invitation delivery failed',
                'accepted' => 'Member invitation accepted',
                default => throw new \LogicException('Unknown invitation audit action.'),
            },
            properties: $channel === null ? [] : ['channel' => $channel],
        );
    }
}

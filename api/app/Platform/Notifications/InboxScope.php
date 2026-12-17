<?php

namespace App\Platform\Notifications;

use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

final readonly class InboxScope
{
    private function __construct(public User $user, public ?int $teamId) {}

    public static function forRequest(Request $request): self
    {
        $user = $request->user('web');
        abort_unless($user instanceof User, 401);

        $team = $request->attributes->get(Team::class);
        // A team route without verified middleware must not silently fall back to the instance inbox.
        abort_if($request->route('team') !== null && ! $team instanceof Team, 404);
        $teamId = $team instanceof Team ? (int) $team->getKey() : null;

        abort_unless(self::readableTypes($user, $teamId) !== [], 403);

        return new self($user, $teamId);
    }

    /** @return list<string> */
    public static function readableTypes(User $user, ?int $teamId): array
    {
        return array_values(array_map(
            static fn (NotificationType $type): string => $type->value,
            array_filter(NotificationType::cases(), static fn (NotificationType $type): bool => self::allows($user, $teamId, $type)),
        ));
    }

    /**
     * The persisted grants can change between two delivery attempts.
     *
     * @phpstan-impure
     */
    public static function allows(User $user, ?int $teamId, NotificationType $type): bool
    {
        if ($type->isPrivateFactorRecovery()) {
            return config('auth.access.user_factor_recovery_enabled') === true
                && Gate::forUser($user)->allows($type->permission());
        }

        if ($teamId !== null && $type !== NotificationType::AccessRequestSubmitted) {
            return false;
        }

        return $teamId === null
            ? Gate::forUser($user)->allows($type->permission())
            : app(TeamPermissions::class)->allows($user, $teamId, $type->permission());
    }
}

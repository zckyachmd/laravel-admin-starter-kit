<?php

namespace App\Platform\Notifications;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;
use JsonException;

final class InboxCursor
{
    private static function context(InboxScope $scope, string $filter): string
    {
        return 'notifications:v1:'.$scope->user->getKey().':'.($scope->teamId ?? 'instance').':'.$filter;
    }

    public static function encode(InboxScope $scope, string $filter, DatabaseNotification $row): string
    {
        return Crypt::encryptString(json_encode([
            self::context($scope, $filter), (string) $row->getRawOriginal('created_at'), $row->id,
        ], JSON_THROW_ON_ERROR));
    }

    /** @return array{string, string} */
    public static function decode(InboxScope $scope, string $filter, string $cursor): array
    {
        try {
            $decoded = json_decode(Crypt::decryptString($cursor), true, 4, JSON_THROW_ON_ERROR);
            if (is_array($decoded) && ($decoded[0] ?? null) === self::context($scope, $filter)
                && is_string($decoded[1] ?? null) && is_string($decoded[2] ?? null)) {
                return [$decoded[1], $decoded[2]];
            }
        } catch (DecryptException|JsonException) {
            // Expired encryption keys and invalid tokens get the same response as a mismatched scope.
        }

        throw ValidationException::withMessages(['cursor' => 'The notification cursor is invalid.']);
    }
}

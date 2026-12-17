<?php

namespace App\Actions\Users;

final class UserSecurityActionReason
{
    public const int LIMIT = 500;

    public const string PATTERN = '/\A(?:[^\p{Cc}\p{Cf}]|[\t\r\n])*\z/u';

    public static function rules(): array
    {
        return ['sometimes', 'nullable', 'string', 'max:'.self::LIMIT, 'regex:'.self::PATTERN];
    }

    public static function sanitize(mixed $reason): ?string
    {
        if (! is_string($reason) || preg_match(self::PATTERN, $reason) !== 1) {
            return null;
        }

        $reason = trim($reason);

        return mb_strlen($reason) <= self::LIMIT && preg_match('/\S/u', $reason) === 1 ? $reason : null;
    }
}

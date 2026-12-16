<?php

namespace App\Enums;

enum UserStatusReason: string
{
    case Policy = 'policy';
    case Security = 'security';
    case AccountRecovery = 'account_recovery';
    case AccountVerification = 'account_verification';
    case Administrative = 'administrative';
    case Other = 'other';

    public const int DETAIL_LIMIT = 500;

    /** @return array{reason: string, reason_detail: string}|null */
    public static function published(mixed $category, mixed $detail): ?array
    {
        if (! is_string($category) || self::tryFrom($category) === null || ! is_string($detail)) {
            return null;
        }

        $detail = trim($detail, " \n\r\t");
        // Keep ordinary textarea formatting, but not invisible controls or malformed legacy values.
        if (preg_match('/\A(?:[^\p{Cc}\p{Cf}]|[\t\r\n]){1,'.self::DETAIL_LIMIT.'}\z/u', $detail) !== 1
            || preg_match('/\S/u', $detail) !== 1) {
            return null;
        }

        return ['reason' => $category, 'reason_detail' => $detail];
    }
}

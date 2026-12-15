<?php

namespace App\Rules;

use Illuminate\Validation\Rules\Password;

final class NewAccountPassword
{
    public const MIN_LENGTH = 16;

    public static function rule(): Password
    {
        return Password::min(self::MIN_LENGTH);
    }
}

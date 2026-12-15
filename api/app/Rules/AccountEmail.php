<?php

namespace App\Rules;

final class AccountEmail
{
    public const MAX_LENGTH = 254;

    public const RFC = 'email:rfc';

    /** @return list<string> */
    public static function rules(): array
    {
        return ['required', 'string', self::RFC, 'max:'.self::MAX_LENGTH];
    }
}

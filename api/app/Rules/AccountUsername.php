<?php

namespace App\Rules;

final class AccountUsername
{
    /** @return list<string> */
    public static function rules(): array
    {
        return ['bail', 'string', 'regex:/\A[a-z0-9][a-z0-9._-]{2,31}\z/iD'];
    }

    public static function normalize(string $username): string
    {
        return strtolower(trim($username));
    }
}

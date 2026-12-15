<?php

namespace App\Rules;

use Illuminate\Validation\Rules\Password;

final class NewAccountPassword extends Password
{
    public const MIN_LENGTH = 16;

    /** @return list<string|BcryptPasswordInput|Password> */
    public static function inputRules(bool $confirmed = false): array
    {
        $rules = [...BcryptPasswordInput::rules(), Password::defaults()];
        if ($confirmed) {
            $rules[] = 'confirmed';
        }

        return $rules;
    }

    public function __construct()
    {
        parent::__construct(self::MIN_LENGTH);
    }
}

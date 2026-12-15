<?php

namespace App\Rules;

use Illuminate\Validation\Rules\Password;

final class NewAccountPassword extends Password
{
    public const MIN_LENGTH = 16;

    public function __construct()
    {
        parent::__construct(self::MIN_LENGTH);
    }
}

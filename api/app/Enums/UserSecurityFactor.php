<?php

namespace App\Enums;

enum UserSecurityFactor: string
{
    case Passkeys = 'passkeys';
    case Totp = 'totp';
}

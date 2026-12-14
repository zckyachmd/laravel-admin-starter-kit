<?php

namespace Tests\Fixtures;

use App\Models\User;
use Laravel\Passkeys\Contracts\PasskeyUser;
use Laravel\Passkeys\PasskeyAuthenticatable;

final class SyntheticPasskeyAdmin extends User implements PasskeyUser
{
    use PasskeyAuthenticatable;

    protected $table = 'users';

    public function getForeignKey(): string
    {
        // The fixture subclass must use the package schema's ordinary user key.
        return 'user_id';
    }
}

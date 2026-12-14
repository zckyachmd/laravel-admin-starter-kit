<?php

namespace App\Auth;

use Illuminate\Auth\EloquentUserProvider;

class EnabledUserProvider extends EloquentUserProvider
{
    public function retrieveByCredentials(#[\SensitiveParameter] array $credentials)
    {
        return parent::retrieveByCredentials([...$credentials, 'is_disabled' => false, 'requires_setup' => false]);
    }
}

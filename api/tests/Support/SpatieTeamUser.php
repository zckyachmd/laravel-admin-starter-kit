<?php

namespace Tests\Support;

use App\Models\User;
use Spatie\Permission\Traits\HasRoles;

/** A package integration fixture, not a Portal authorization model. */
class SpatieTeamUser extends User
{
    use HasRoles;

    protected $table = 'users';

    protected string $guard_name = 'web';
}

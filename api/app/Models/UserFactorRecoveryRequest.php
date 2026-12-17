<?php

namespace App\Models;

use App\Enums\UserSecurityFactor;
use Illuminate\Database\Eloquent\Model;

final class UserFactorRecoveryRequest extends Model
{
    protected $table = 'user_factor_recovery_requests';

    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'actor_id' => 'integer',
            'target_id' => 'integer',
            'factor' => UserSecurityFactor::class,
            'expires_at' => 'datetime',
            'approved_at' => 'datetime',
            'consumed_at' => 'datetime',
        ];
    }
}

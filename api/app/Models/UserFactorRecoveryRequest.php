<?php

namespace App\Models;

use App\Enums\UserSecurityFactor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $actor_id
 * @property string $target_id
 * @property UserSecurityFactor $factor
 * @property Carbon $expires_at
 * @property Carbon|null $approved_at
 * @property Carbon|null $consumed_at
 */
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
            'factor' => UserSecurityFactor::class,
            'expires_at' => 'datetime',
            'approved_at' => 'datetime',
            'consumed_at' => 'datetime',
        ];
    }
}

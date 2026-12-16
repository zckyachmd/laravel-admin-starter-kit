<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int|null $team_id
 * @property int $scope_key
 * @property int $user_id
 * @property int|null $pending_user_id
 * @property string $reason
 * @property Carbon $requested_at
 * @property Carbon|null $resolved_at
 */
final class PortalAccessRequest extends Model
{
    public $timestamps = false;

    protected $table = 'user_access_requests';

    protected function casts(): array
    {
        return ['requested_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}

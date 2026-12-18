<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $user_id
 * @property string $endpoint_hash
 * @property string $endpoint
 * @property string $p256dh
 * @property string $auth
 */
#[Fillable(['user_id', 'endpoint_hash', 'endpoint', 'p256dh', 'auth', 'vapid_fingerprint', 'expires_at'])]
#[Hidden(['endpoint_hash', 'endpoint', 'p256dh', 'auth', 'vapid_fingerprint'])]
class WebPushSubscription extends Model
{
    protected function casts(): array
    {
        return [
            'endpoint' => 'encrypted',
            'p256dh' => 'encrypted',
            'auth' => 'encrypted',
            'expires_at' => 'immutable_datetime',
        ];
    }
}

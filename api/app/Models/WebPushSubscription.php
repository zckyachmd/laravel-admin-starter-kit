<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property int $user_id
 * @property string $endpoint
 * @property string $p256dh
 * @property string $auth
 */
class WebPushSubscription extends Model
{
    protected $fillable = ['user_id', 'endpoint_hash', 'endpoint', 'p256dh', 'auth', 'vapid_fingerprint', 'expires_at'];

    protected $hidden = ['endpoint_hash', 'endpoint', 'p256dh', 'auth', 'vapid_fingerprint'];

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

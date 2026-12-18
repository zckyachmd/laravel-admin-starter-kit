<?php

namespace App\Models\Concerns;

use Illuminate\Support\Str;
use LogicException;

trait HasPublicId
{
    protected static function bootHasPublicId(): void
    {
        static::creating(function (self $model): void {
            $model->public_id = (string) Str::uuid7();
        });
        static::updating(function (self $model): void {
            if ($model->isDirty('public_id')) {
                throw new LogicException('A public identifier cannot be changed.');
            }
        });
    }
}

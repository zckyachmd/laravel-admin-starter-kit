<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use LogicException;

trait HasPublicId
{
    use HasUuids;

    public function setUniqueIds(): void
    {
        $this->id = $this->newUniqueId();
    }

    protected static function bootHasPublicId(): void
    {
        static::updating(function (self $model): void {
            if ($model->isDirty('id')) {
                throw new LogicException('A public identifier cannot be changed.');
            }
        });
    }
}

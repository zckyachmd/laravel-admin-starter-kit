<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use LogicException;

trait HasPublicId
{
    use HasUuids;

    public function uniqueIds(): array
    {
        return ['public_id'];
    }

    public function setUniqueIds(): void
    {
        $this->public_id = $this->newUniqueId();
    }

    protected static function bootHasPublicId(): void
    {
        static::updating(function (self $model): void {
            if ($model->isDirty('public_id')) {
                throw new LogicException('A public identifier cannot be changed.');
            }
        });
    }
}

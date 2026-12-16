<?php

namespace App\Actions\Settings;

use App\Platform\Settings\InstanceSettings;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Spatie\LaravelSettings\SettingsRepositories\SettingsRepository;

final class SyncSettingsCatalog
{
    public function __invoke(): int
    {
        return DB::transaction(function (): int {
            $repository = app(SettingsRepository::class);
            $added = 0;
            foreach (InstanceSettings::catalog() as $group => $definitions) {
                $stored = $repository->getPropertiesInGroup($group);
                foreach ($definitions as $key => $definition) {
                    if (array_key_exists($key, $stored)) {
                        continue;
                    }

                    try {
                        $repository->createProperty($group, $key, $definition['default']);
                        $added++;
                    } catch (UniqueConstraintViolationException) {
                        // A concurrent sync or writer added this key. Keep its value.
                    }
                }
            }

            return $added;
        }, attempts: 3);
    }
}

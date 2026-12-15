<?php

namespace App\Actions\Settings;

use App\Platform\Settings\SettingsCatalog;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

final class SyncSettingsCatalog
{
    public function __invoke(): int
    {
        return DB::transaction(function (): int {
            $defaults = SettingsCatalog::defaults();
            $added = 0;
            $stored = DB::table('portal_settings')->whereIn('key', array_keys($defaults))->pluck('key');

            foreach ($defaults as $key => $enabled) {
                if ($stored->containsStrict($key)) {
                    continue;
                }

                try {
                    DB::table('portal_settings')->insert(['key' => $key, 'value' => $enabled]);
                    $added++;
                } catch (UniqueConstraintViolationException) {
                    // A concurrent sync or writer added this key. Keep its value.
                }
            }

            return $added;
        }, attempts: 3);
    }
}

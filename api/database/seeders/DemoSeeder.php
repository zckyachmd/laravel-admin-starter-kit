<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class DemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local', 'testing')) {
            throw new RuntimeException('Demo data is only available in local and testing environments.');
        }

        if (! DB::table('first_admin_claims')->where('id', 1)->exists()) {
            throw new RuntimeException('Provision the first admin before seeding demo data.');
        }

        $user = User::query()->firstOrCreate(
            ['email' => 'sample@example.test'],
            [
                'name' => 'Sample User',
                'password' => Str::random(48),
                'is_admin' => false,
                'is_disabled' => true,
            ],
        );

        if (! $user->exists) {
            throw new RuntimeException('Demo account creation was cancelled.');
        }
    }
}

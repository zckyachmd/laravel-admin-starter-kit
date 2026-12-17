<?php

namespace Database\Seeders;

use App\Platform\Development\LocalUsersDemo;
use Illuminate\Database\Seeder;

final class DemoSeeder extends Seeder
{
    public function run(): void
    {
        LocalUsersDemo::assertCanSeed();

        $this->call(UsersDemoSeeder::class);
    }
}

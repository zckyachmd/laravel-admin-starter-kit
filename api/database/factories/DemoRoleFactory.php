<?php

namespace Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Spatie\Permission\Models\Role;

/** @extends Factory<Role> */
final class DemoRoleFactory extends Factory
{
    protected $model = Role::class;

    public function definition(): array
    {
        return ['name' => 'fixture-'.fake()->unique()->slug(), 'guard_name' => 'web'];
    }
}

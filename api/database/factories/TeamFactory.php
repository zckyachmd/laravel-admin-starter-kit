<?php

namespace Database\Factories;

use App\Models\Team;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Team> */
final class TeamFactory extends Factory
{
    protected $model = Team::class;

    public function definition(): array
    {
        $slug = 'fixture-'.fake()->unique()->slug();

        return ['slug' => $slug, 'name' => str_replace('-', ' ', ucfirst($slug)), 'archived_at' => null];
    }
}

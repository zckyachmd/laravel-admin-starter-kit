<?php

namespace Tests\Feature\Api\V1\Account;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccountPreferencesTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/account/preferences';

    private const DEFAULTS = ['locale' => 'en', 'theme' => 'system'];

    private const PREFERENCES = ['locale' => 'id', 'theme' => 'dark'];

    public function test_defaults_are_read_without_creating_a_row(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');

        $this->getJson(self::PATH)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => self::DEFAULTS]);
        $this->assertDatabaseEmpty('account_preferences');
    }

    public function test_preferences_are_upserted_for_the_signed_in_account_and_deleted_with_it(): void
    {
        $owner = User::factory()->create(['is_admin' => true]);
        $other = User::factory()->create(['is_admin' => true]);

        $this->actingAs($other, 'web')->putJson(self::PATH, ['locale' => 'en', 'theme' => 'light'])->assertOk();

        $this->actingAs($owner, 'web')->putJson(self::PATH, self::DEFAULTS)->assertOk();
        $this->putJson(self::PATH.'?user_id='.$other->id, self::PREFERENCES)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => self::PREFERENCES]);

        $this->getJson(self::PATH)->assertOk()->assertExactJson(['data' => self::PREFERENCES]);
        $this->actingAs($other, 'web')->getJson(self::PATH)->assertOk()
            ->assertExactJson(['data' => ['locale' => 'en', 'theme' => 'light']]);
        $this->assertDatabaseCount('account_preferences', 2);

        $owner->delete();
        $this->assertDatabaseMissing('account_preferences', ['user_id' => $owner->id]);
        $this->assertDatabaseCount('account_preferences', 1);
    }

    public function test_both_routes_require_an_enabled_administrator(): void
    {
        $this->getJson(self::PATH)->assertUnauthorized()->assertJsonStructure(['message']);
        $this->putJson(self::PATH, self::PREFERENCES)->assertUnauthorized()->assertJsonStructure(['message']);

        foreach ([[], ['is_admin' => true, 'is_disabled' => true]] as $attributes) {
            $this->actingAs(User::factory()->create($attributes), 'web');
            $this->getJson(self::PATH)->assertForbidden()->assertJsonStructure(['message']);
            $this->putJson(self::PATH, self::PREFERENCES)->assertForbidden()->assertJsonStructure(['message']);
        }

        $this->assertDatabaseEmpty('account_preferences');
    }

    public function test_only_the_two_json_fields_are_accepted(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');

        $this->putJson(self::PATH.'?theme=dark', ['locale' => 'id'])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences.theme');
        $this->putJson(self::PATH, ['theme' => 'system'])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences.locale');
        $this->putJson(self::PATH, ['locale' => 'fr', 'theme' => ['dark']])
            ->assertUnprocessable()->assertJsonValidationErrors(['preferences.locale', 'preferences.theme']);
        $this->putJson(self::PATH, self::PREFERENCES + ['user_id' => 2])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences');
        $this->put(self::PATH, self::PREFERENCES, ['Content-Type' => 'application/x-www-form-urlencoded'])
            ->assertUnprocessable()->assertJsonStructure(['message', 'errors']);

        $this->assertDatabaseEmpty('account_preferences');
    }

    public function test_put_requires_a_valid_csrf_header_even_for_same_origin(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $xsrf = $this->get('/api/v1/auth/csrf')->assertNoContent()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = ['Sec-Fetch-Site' => 'same-origin'];
        $this->putJson(self::PATH, self::PREFERENCES, $headers)->assertStatus(419)->assertJsonStructure(['message']);
        $this->putJson(self::PATH, self::PREFERENCES, $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->assertDatabaseEmpty('account_preferences');

        $this->putJson(self::PATH, self::PREFERENCES, $headers + ['X-XSRF-TOKEN' => $xsrf])
            ->assertOk()->assertExactJson(['data' => self::PREFERENCES]);
    }

    public function test_writes_are_throttled(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->putJson(self::PATH, self::PREFERENCES)->assertOk();
        }

        $this->putJson(self::PATH, self::DEFAULTS)->assertTooManyRequests();
        $this->getJson(self::PATH)->assertOk()->assertExactJson(['data' => self::PREFERENCES]);
    }
}

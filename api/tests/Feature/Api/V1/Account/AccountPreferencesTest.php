<?php

namespace Tests\Feature\Api\V1\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class AccountPreferencesTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/account/preferences';

    private const DEFAULTS = ['locale' => 'en', 'theme' => 'system', 'web_push_enabled' => true, 'timezone' => null];

    private const OPTED_OUT = ['locale' => 'id', 'theme' => 'dark', 'web_push_enabled' => false, 'timezone' => null];

    private const PREFERENCES = ['locale' => 'id', 'theme' => 'dark'];

    public function test_defaults_are_read_without_creating_a_row(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        $this->getJson(self::PATH)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => self::DEFAULTS]);
        $this->assertDatabaseEmpty('user_preferences');
    }

    public function test_session_includes_only_current_users_preferences_when_requested_and_authorized(): void
    {
        $session = '/api/v1/auth/session';
        $include = ['Prefer' => 'include-account-preferences'];
        $this->getJson($session, $include)->assertUnauthorized()->assertJsonMissingPath('meta');

        $member = User::factory()->create();
        $this->actingAsPreferencesAccount($member)->getJson($session, $include)->assertForbidden()->assertJsonMissingPath('meta');

        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $this->actingAsPreferencesAccount($other)->putJson(self::PATH, ['locale' => 'en', 'theme' => 'light'])->assertOk();

        $this->actingAsPreferencesAccount($owner)->getJson($session)->assertOk()->assertJsonMissingPath('meta');
        $this->getJson($session.'?user_id='.$other->public_id, $include)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('meta.account_preferences', self::DEFAULTS);
        $this->assertDatabaseCount('user_preferences', 1);

        $this->putJson(self::PATH, self::PREFERENCES)->assertOk();
        $this->getJson($session, $include)->assertOk()
            ->assertJsonPath('meta.account_preferences', self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]);

        Gate::define(PermissionCatalog::MANAGE_OWN_ACCOUNT, fn (): bool => false);
        $this->getJson(self::PATH)->assertForbidden();
        $this->getJson($session, $include)->assertOk()->assertJsonMissingPath('meta');

        $owner->forceFill(['is_disabled' => true])->save();
        $this->getJson($session, $include)->assertForbidden()->assertJsonMissingPath('meta');
    }

    public function test_preferences_are_upserted_for_the_signed_in_account_and_deleted_with_it(): void
    {
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();

        $this->actingAsPreferencesAccount($other)->putJson(self::PATH, ['locale' => 'en', 'theme' => 'light'])->assertOk();

        $this->actingAsPreferencesAccount($owner)->putJson(self::PATH, self::DEFAULTS)->assertOk();
        $this->putJson(self::PATH.'?user_id='.$other->public_id, self::PREFERENCES)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]]);

        $this->getJson(self::PATH)->assertOk()->assertExactJson(['data' => self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]]);
        $this->actingAsPreferencesAccount($other)->getJson(self::PATH)->assertOk()
            ->assertExactJson(['data' => ['locale' => 'en', 'theme' => 'light', 'web_push_enabled' => true, 'timezone' => null]]);
        $this->assertDatabaseCount('user_preferences', 2);

        $owner->delete();
        $this->assertDatabaseMissing('user_preferences', ['user_id' => $owner->id]);
        $this->assertDatabaseCount('user_preferences', 1);
    }

    public function test_web_push_opt_out_is_account_scoped_and_survives_legacy_preference_updates(): void
    {
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $this->actingAsPreferencesAccount($owner)->putJson(self::PATH, self::OPTED_OUT)
            ->assertOk()->assertExactJson(['data' => self::OPTED_OUT]);
        $this->putJson(self::PATH, self::PREFERENCES)->assertOk()
            ->assertExactJson(['data' => self::OPTED_OUT]);
        $this->getJson(self::PATH)->assertJsonPath('data.web_push_enabled', false);
        $this->getJson('/api/v1/auth/session', ['Prefer' => 'include-account-preferences'])
            ->assertOk()->assertJsonPath('meta.account_preferences.web_push_enabled', false);

        $this->actingAsPreferencesAccount($other)->getJson(self::PATH)
            ->assertOk()->assertJsonPath('data.web_push_enabled', true);
        $this->actingAsPreferencesAccount($owner)->putJson(self::PATH, self::DEFAULTS)
            ->assertOk()->assertJsonPath('data.web_push_enabled', true);
    }

    public function test_timezone_is_per_account_and_omission_preserves_it_but_null_resets_it(): void
    {
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $this->actingAsPreferencesAccount($owner)->putJson(self::PATH, self::PREFERENCES + ['timezone' => 'Asia/Jakarta'])
            ->assertOk()->assertJsonPath('data.timezone', 'Asia/Jakarta');
        $this->assertDatabaseHas('user_preferences', ['user_id' => $owner->id, 'timezone' => 'Asia/Jakarta']);

        $this->putJson(self::PATH, ['locale' => 'en', 'theme' => 'light'])
            ->assertOk()->assertJsonPath('data.timezone', 'Asia/Jakarta');
        $this->getJson('/api/v1/auth/session', ['Prefer' => 'include-account-preferences'])
            ->assertOk()->assertJsonPath('meta.account_preferences.timezone', 'Asia/Jakarta');

        $this->actingAsPreferencesAccount($other)->getJson(self::PATH)->assertOk()->assertExactJson(['data' => self::DEFAULTS]);
        $this->actingAsPreferencesAccount($owner)->putJson(self::PATH, self::PREFERENCES + ['timezone' => 'UTC'])
            ->assertOk()->assertJsonPath('data.timezone', 'UTC');
        $this->putJson(self::PATH, self::PREFERENCES + ['timezone' => null])
            ->assertOk()->assertExactJson(['data' => self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]]);
        $this->assertDatabaseHas('user_preferences', ['user_id' => $owner->id, 'timezone' => null]);
    }

    public function test_timezone_rejects_unlisted_names_offsets_abbreviations_and_non_strings(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        foreach (['Mars/Olympus', '+07:00', 'WIB', 'asia/jakarta', ['Asia/Jakarta']] as $value) {
            $this->putJson(self::PATH, self::PREFERENCES + ['timezone' => $value])
                ->assertUnprocessable()->assertJsonValidationErrors('preferences.timezone');
        }

        $this->assertDatabaseEmpty('user_preferences');
    }

    public function test_both_routes_require_an_enabled_administrator(): void
    {
        $this->getJson(self::PATH)->assertUnauthorized()->assertJsonStructure(['message']);
        $this->putJson(self::PATH, self::PREFERENCES)->assertUnauthorized()->assertJsonStructure(['message']);

        foreach ([[], ['is_admin' => true, 'is_disabled' => true]] as $attributes) {
            $this->actingAsPreferencesAccount(User::factory()->create($attributes));
            $this->getJson(self::PATH)->assertForbidden()->assertJsonStructure(['message']);
            $this->putJson(self::PATH, self::PREFERENCES)->assertForbidden()->assertJsonStructure(['message']);
        }

        $this->assertDatabaseEmpty('user_preferences');
    }

    public function test_only_supported_json_fields_are_accepted(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        $this->putJson(self::PATH.'?theme=dark', [])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences');
        $this->putJson(self::PATH, ['theme' => null])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences.theme');
        $this->putJson(self::PATH, ['locale' => 'fr', 'theme' => ['dark']])
            ->assertUnprocessable()->assertJsonValidationErrors(['preferences.locale', 'preferences.theme']);
        $this->putJson(self::PATH, self::PREFERENCES + ['user_id' => 2])
            ->assertUnprocessable()->assertJsonValidationErrors('preferences');
        $this->put(self::PATH, self::PREFERENCES, ['Content-Type' => 'application/x-www-form-urlencoded'])
            ->assertUnprocessable()->assertJsonStructure(['message', 'errors']);

        $this->assertDatabaseEmpty('user_preferences');
    }

    public function test_independent_partial_writes_preserve_other_fields_and_seed_defaults_once(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        $this->putJson(self::PATH.'?theme=dark', ['locale' => 'id'])->assertOk()
            ->assertJsonPath('data.locale', 'id')->assertJsonPath('data.theme', 'system');
        $this->putJson(self::PATH, ['theme' => 'dark'])->assertOk()
            ->assertJsonPath('data.locale', 'id')->assertJsonPath('data.theme', 'dark');
        $this->putJson(self::PATH, ['timezone' => 'Asia/Jakarta', 'web_push_enabled' => false])->assertOk()
            ->assertJsonPath('data.locale', 'id')->assertJsonPath('data.theme', 'dark')
            ->assertJsonPath('data.timezone', 'Asia/Jakarta')->assertJsonPath('data.web_push_enabled', false);
    }

    public function test_web_push_preference_accepts_only_json_booleans(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        foreach ([0, '0', null] as $value) {
            $this->putJson(self::PATH, self::PREFERENCES + ['web_push_enabled' => $value])
                ->assertUnprocessable()->assertJsonValidationErrors('preferences.web_push_enabled');
        }

        $this->assertDatabaseEmpty('user_preferences');
    }

    public function test_put_requires_a_valid_csrf_header_even_for_same_origin(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());
        $xsrf = $this->get('/api/v1/auth/csrf')->assertNoContent()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = ['Sec-Fetch-Site' => 'same-origin'];
        $this->putJson(self::PATH, self::PREFERENCES, $headers)->assertStatus(419)->assertJsonStructure(['message']);
        $this->putJson(self::PATH, self::PREFERENCES, $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->assertDatabaseEmpty('user_preferences');

        $this->putJson(self::PATH, self::PREFERENCES, $headers + ['X-XSRF-TOKEN' => $xsrf])
            ->assertOk()->assertExactJson(['data' => self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]]);
    }

    public function test_preferences_require_the_current_account_header_after_a_session_change(): void
    {
        $first = $this->createPortalAdmin();
        $second = $this->createPortalAdmin();
        $firstValues = ['locale' => 'id', 'theme' => 'dark'];
        $secondValues = ['locale' => 'en', 'theme' => 'light'];

        $this->actingAsPreferencesAccount($first)->putJson(self::PATH, $firstValues)->assertOk();
        $this->actingAsPreferencesAccount($second)->putJson(self::PATH, $secondValues)->assertOk();
        $this->withoutHeader('X-Expected-Account')->getJson(self::PATH)->assertConflict()->assertJsonMissingPath('data');
        $this->putJson(self::PATH, $firstValues)->assertConflict()->assertJsonMissingPath('data');
        $stale = ['X-Expected-Account' => $first->public_id];
        $this->getJson(self::PATH, $stale)->assertConflict()->assertJsonMissingPath('data');
        $this->putJson(self::PATH, $firstValues, $stale)->assertConflict()->assertJsonMissingPath('data');
        $legacy = ['X-Expected-Account' => (string) $second->id];
        $this->getJson(self::PATH, $legacy)->assertConflict()->assertJsonMissingPath('data');
        $this->putJson(self::PATH, $firstValues, $legacy)->assertConflict()->assertJsonMissingPath('data');
        $this->assertDatabaseHas('user_preferences', ['user_id' => $second->id] + $secondValues);
        $this->actingAsPreferencesAccount($second)->getJson(self::PATH)->assertOk()->assertJsonPath('data.theme', 'light');
    }

    private function actingAsPreferencesAccount(User $user): self
    {
        return $this->actingAs($user, 'web')->withHeader('X-Expected-Account', $user->public_id);
    }

    public function test_writes_are_throttled(): void
    {
        $this->actingAsPreferencesAccount($this->createPortalAdmin());

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->putJson(self::PATH, self::PREFERENCES)->assertOk();
        }

        $this->putJson(self::PATH, self::DEFAULTS)->assertTooManyRequests();
        $this->getJson(self::PATH)->assertOk()->assertExactJson(['data' => self::PREFERENCES + ['web_push_enabled' => true, 'timezone' => null]]);
    }
}

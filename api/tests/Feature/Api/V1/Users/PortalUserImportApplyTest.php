<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class PortalUserImportApplyTest extends TestCase
{
    use RefreshDatabase;

    private const APPLY = '/api/v1/users/import/apply';

    private const HISTORY = '/api/v1/users/import/history';

    private const CSV = "name,email\nNew Member,new@example.test\n";

    public function test_apply_creates_only_new_inactive_members_and_records_private_batch_history(): void
    {
        Notification::fake();
        $actor = User::factory()->create(['is_admin' => true]);
        $existing = User::factory()->create(['email' => 'Registered@Example.test']);
        $original = $existing->refresh()->getRawOriginal();
        $this->actingAs($actor, 'web');
        $csv = self::CSV."Other,other@example.test\nChanged,registered@example.test\nInvalid,not-an-email\n"
            ."Duplicate,DUP@example.test\nDuplicate Again,dup@example.test\n";

        $first = $this->upload($csv)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'batch_id' => 1,
                'counts' => ['created' => 2, 'skipped' => 1, 'rejected' => 3],
                'data' => [
                    ['line' => 2, 'status' => 'created', 'reasons' => []],
                    ['line' => 3, 'status' => 'created', 'reasons' => []],
                    ['line' => 4, 'status' => 'skipped', 'reasons' => ['registered_email']],
                    ['line' => 5, 'status' => 'rejected', 'reasons' => ['invalid_email']],
                    ['line' => 6, 'status' => 'rejected', 'reasons' => ['duplicate_email']],
                    ['line' => 7, 'status' => 'rejected', 'reasons' => ['duplicate_email']],
                ],
            ]);

        $new = User::query()->where('email', 'new@example.test')->firstOrFail();
        $other = User::query()->where('email', 'other@example.test')->firstOrFail();
        self::assertSame('New Member', $new->name);
        self::assertTrue($new->is_disabled);
        self::assertTrue($new->requires_setup);
        self::assertFalse($new->is_admin);
        self::assertNull($new->email_verified_at);
        self::assertNull($new->remember_token);
        self::assertNotSame($new->password, $other->password);
        self::assertNotNull(password_get_info($new->password)['algo']);
        $first->assertDontSee($new->password);

        $this->upload($csv)->assertOk()
            ->assertJsonPath('counts', ['created' => 0, 'skipped' => 3, 'rejected' => 3]);
        $this->assertDatabaseCount('users', 4);
        $this->assertDatabaseCount('user_status_audits', 0);
        self::assertSame($original, $existing->refresh()->getRawOriginal());
        self::assertSame($new->password, $new->fresh()->password);
        Notification::assertNothingSent();

        $this->assertDatabaseCount('user_import_audits', 2);
        $this->getJson(self::HISTORY)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonStructure(['data' => [
                ['id', 'actor_id', 'created_at', 'created', 'skipped', 'rejected'],
                ['id', 'actor_id', 'created_at', 'created', 'skipped', 'rejected'],
            ]])
            ->assertJsonPath('data.0.actor_id', $actor->id)
            ->assertJsonPath('data.0.created', 0)
            ->assertJsonPath('data.1.created', 2)
            ->assertDontSee('example.test')->assertDontSee('New Member');
    }

    public function test_apply_requires_an_enabled_admin_same_origin_explicit_csrf_and_confirmation(): void
    {
        $this->upload()->assertUnauthorized();
        $this->getJson(self::HISTORY)->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'web');
        $this->upload()->assertForbidden();
        $this->getJson(self::HISTORY)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web');
        $this->upload()->assertForbidden();
        $this->getJson(self::HISTORY)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $this->upload(headers: ['Origin' => 'https://other.example.test'])->assertForbidden();
        $this->upload(headers: ['Sec-Fetch-Site' => 'same-site'])->assertForbidden();

        $csrf = $this->getJson('/api/v1/users')->assertOk()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');
        $this->upload(headers: ['Sec-Fetch-Site' => 'same-origin'])->assertStatus(419);
        $headers = ['Sec-Fetch-Site' => 'same-origin', 'X-XSRF-TOKEN' => $csrf];
        $this->upload(headers: $headers, confirmation: null)->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        $this->upload(headers: $headers, confirmation: 'update')->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        $this->assertDatabaseCount('user_import_audits', 0);
        $this->upload(headers: $headers)->assertOk();
    }

    public function test_apply_revalidates_file_and_candidate_limits_before_writing(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $this->upload("name,email,role\nSynthetic Name,new@example.test,admin\n")
            ->assertUnprocessable()->assertJsonValidationErrors('file')->assertDontSee('Synthetic Name');
        $this->upload(str_repeat(' ', 256 * 1024 + 1))->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload(self::CSV.str_repeat("\n", 1000))->assertUnprocessable()->assertJsonValidationErrors('file');
        $candidates = array_map(static fn (int $i): string => "Candidate,candidate{$i}@example.test\n", range(1, 26));
        $this->upload("name,email\n".implode($candidates))->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->assertDatabaseCount('user_import_audits', 0);
        $this->assertDatabaseCount('users', 1);
    }

    public function test_database_unique_collision_skips_the_winning_account(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        User::creating(static function (User $candidate): void {
            // Simulate another writer committing after the lookup and before the insert.
            $candidate->getConnection()->table('users')->insert([
                'name' => 'Winning account',
                'email' => $candidate->email,
                'password' => Hash::make(bin2hex(random_bytes(32))),
                'is_disabled' => false,
            ]);
        });

        $this->upload()->assertOk()->assertJsonPath('data.0.reasons', ['registered_email']);
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseHas('users', [
            'name' => 'Winning account', 'email' => 'new@example.test', 'is_disabled' => false,
        ]);
    }

    public function test_apply_is_rate_limited(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->upload()->assertOk();
        }

        $this->upload()->assertTooManyRequests();
        $this->assertDatabaseCount('user_import_audits', 5);
        $this->assertDatabaseCount('users', 2);
    }

    public function test_unexpected_write_failure_rolls_back_accounts_and_audit(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        User::creating(static function (User $user): bool {
            return $user->email !== 'blocked@example.test';
        });

        $this->upload(self::CSV."Blocked,blocked@example.test\n")->assertServiceUnavailable();
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('user_import_audits', 0);
    }

    /** @param array<string, string> $headers */
    private function upload(string $csv = self::CSV, array $headers = [], ?string $confirmation = 'create-only'): TestResponse
    {
        return $this->post(self::APPLY, [
            'file' => UploadedFile::fake()->createWithContent('users.csv', $csv),
            'confirmation' => $confirmation,
        ], $headers + ['Content-Type' => 'multipart/form-data; boundary=test', 'Accept' => 'application/json']);
    }
}

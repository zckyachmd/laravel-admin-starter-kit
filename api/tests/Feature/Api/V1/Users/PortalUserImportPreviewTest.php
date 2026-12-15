<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class PortalUserImportPreviewTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users/import/preview';

    public function test_enabled_admin_previews_rows_without_creating_or_changing_accounts(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $existing = User::factory()->create(['name' => 'Bima Before', 'email' => 'bima@example.test']);

        $this->actingAs($admin, 'web');
        $this->upload("name,email\nAyu,ayu@example.test\nBima After,BIMA@example.test\nUnknown,not-an-email\n")
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => [
                ['line' => 2, 'data' => ['name' => 'Ayu', 'email' => 'ayu@example.test'], 'errors' => []],
                ['line' => 3, 'data' => ['name' => 'Bima After', 'email' => 'bima@example.test'], 'errors' => []],
                ['line' => 4, 'data' => null, 'errors' => ['invalid_email']],
            ]]);

        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseMissing('users', ['email' => 'ayu@example.test']);
        self::assertSame('Bima Before', $existing->refresh()->name);
        $this->assertDatabaseCount('user_status_audits', 0);
    }

    public function test_only_enabled_admins_on_same_origin_can_preview(): void
    {
        $csv = "name,email\nAyu,ayu@example.test\n";

        $this->upload($csv)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs(User::factory()->create(), 'web');
        $this->upload($csv)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web');
        $this->upload($csv)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $this->upload($csv, ['Origin' => 'https://other.example.test'])->assertForbidden();
        $this->upload($csv, ['Sec-Fetch-Site' => 'same-site'])->assertForbidden();
    }

    public function test_requires_csrf_for_a_real_browser_session(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $csrf = $this->getJson('/api/v1/users')->assertOk()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');
        $csv = "name,email\nAyu,ayu@example.test\n";

        $this->upload($csv, ['Sec-Fetch-Site' => 'same-origin'])->assertStatus(419);
        $this->upload($csv, ['Sec-Fetch-Site' => 'same-origin', 'X-XSRF-TOKEN' => $csrf])->assertOk();
    }

    public function test_invalid_files_report_only_the_file_field_and_never_echo_rows(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');

        $this->postJson(self::PATH, ['file' => 'not an upload'])->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload("Name,Role,Status\nSynthetic Name,Member,Active\n")
            ->assertUnprocessable()->assertJsonValidationErrors('file')->assertDontSee('Synthetic Name');
        $this->upload(str_repeat(' ', 256 * 1024 + 1))->assertUnprocessable()->assertJsonValidationErrors('file');
    }

    /**
     * @param  array<string, string>  $headers
     */
    private function upload(string $contents, array $headers = []): TestResponse
    {
        return $this->post(self::PATH, ['file' => UploadedFile::fake()->createWithContent('users.csv', $contents)],
            $headers + ['Content-Type' => 'multipart/form-data; boundary=test', 'Accept' => 'application/json']);
    }
}

<?php

namespace Tests\Feature\Api\V1\System;

use App\Models\User;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

final class ClientErrorReportTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/client-errors';

    private const EVENT = [
        'event_id' => '8776baf9-e694-4eb1-8902-c346fa036dda',
        'module' => 'notifications',
        'kind' => 'api_server_error',
        'status' => 503,
        'api_request_id' => '0123456789abcdef0123456789abcdef',
    ];

    public function test_only_safe_fields_and_the_server_owned_actor_and_request_id_reach_the_log(): void
    {
        Log::spy();
        $user = $this->createPortalAdmin();
        $requestId = 'fedcba9876543210fedcba9876543210';
        $this->actingAs($user)->withServerVariables(['PORTAL_REQUEST_ID' => $requestId])
            ->postJson(self::PATH, self::EVENT + [
                'page' => 'dashboard',
                'actor_id' => 'spoofed',
                'request_id' => 'spoofed',
                'message' => 'secret-message',
                'stack' => 'private-stack',
            ])->assertNoContent()->assertHeader('X-Request-ID', $requestId);
        Log::shouldHaveReceived('warning')->once()->with('portal.client.error', [
            'request_id' => $requestId,
            'actor_id' => $user->getAuthIdentifier(),
            ...self::EVENT,
            'page_template' => '/dashboard',
            'error_message' => 'The browser received an API server error.',
        ]);
    }

    public function test_runtime_error_reports_use_the_configured_page_and_never_client_supplied_urls(): void
    {
        config(['portal.prefix' => 'workspace']);
        Log::spy();
        $this->actingAs($this->createPortalAdmin())->postJson(self::PATH, [
            'event_id' => self::EVENT['event_id'],
            'module' => 'activity',
            'kind' => 'runtime_error',
            'page_template' => '/private-user?token=secret',
            'message' => 'untrusted message',
        ])->assertNoContent();

        Log::shouldHaveReceived('warning')->once()->withArgs(
            fn (string $event, array $context): bool => $event === 'portal.client.error'
                && $context['module'] === 'activity'
                && $context['page_template'] === '/workspace/activity'
                && $context['error_message'] === 'Unexpected JavaScript runtime error.'
                && ! array_key_exists('message', $context),
        );
    }

    public function test_portal_access_and_real_same_origin_csrf_are_required(): void
    {
        $this->postJson(self::PATH, self::EVENT)->assertUnauthorized();
        $this->actingAs(User::factory()->create())->postJson(self::PATH, self::EVENT)->assertForbidden();
        $this->actingAs($this->createPortalAdmin());
        $this->app->instance('env', 'local');
        $token = str_repeat('x', 40);
        $this->withSession(['_token' => $token]);
        $this->postJson(self::PATH, self::EVENT)->assertStatus(419);
        $encrypter = app('encrypter');
        $headers = ['X-XSRF-TOKEN' => $encrypter->encrypt(CookieValuePrefix::create('XSRF-TOKEN', $encrypter->getKey()).$token, false)];
        $this->postJson(self::PATH, self::EVENT, $headers + ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->postJson(self::PATH, self::EVENT, $headers)->assertNoContent();
    }

    public function test_invalid_fields_status_and_oversized_reports_are_rejected(): void
    {
        $this->actingAs($this->createPortalAdmin());
        $this->postJson(self::PATH, [...self::EVENT, 'module' => 'unknown'])->assertUnprocessable();
        $this->postJson(self::PATH, [...self::EVENT, 'page' => '/users?secret=invalid'])->assertUnprocessable();
        $this->postJson(self::PATH, [...self::EVENT, 'api_request_id' => 'contents'])->assertUnprocessable();
        $this->postJson(self::PATH, [...self::EVENT, 'status' => 401])->assertUnprocessable();
        $this->postJson(self::PATH, array_diff_key(self::EVENT, ['status' => true]))->assertUnprocessable();
        $this->postJson(self::PATH, self::EVENT + ['message' => str_repeat('x', 1024)])->assertStatus(413);
    }

    public function test_abusive_clients_are_throttled(): void
    {
        $this->actingAs($this->createPortalAdmin());
        for ($i = 0; $i < 10; $i++) {
            $this->postJson(self::PATH, self::EVENT)->assertNoContent();
        }

        $this->postJson(self::PATH, self::EVENT)->assertTooManyRequests();
    }
}

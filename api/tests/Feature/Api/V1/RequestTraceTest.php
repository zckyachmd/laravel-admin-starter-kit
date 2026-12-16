<?php

namespace Tests\Feature\Api\V1;

use Illuminate\Contracts\Queue\Job;
use Illuminate\Database\QueryException;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use PDOException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

final class RequestTraceTest extends TestCase
{
    public function test_successful_health_probes_get_unique_ids_but_no_log_records(): void
    {
        $log = Log::spy();
        $spoof = str_repeat('a', 32);
        $first = $this->withHeaders([
            'X-Request-ID' => $spoof,
            'Portal-Request-ID' => $spoof,
        ])->getJson('/api/v1/health')->assertOk()->headers->get('X-Request-ID');
        $second = $this->getJson('/up')->assertOk()->headers->get('X-Request-ID');

        $this->assertMatchesRegularExpression('/\A[a-f0-9]{32}\z/', $first);
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{32}\z/', $second);
        $this->assertNotSame($spoof, $first);
        $this->assertNotSame($first, $second);
        $log->shouldNotHaveReceived('log');
    }

    public function test_not_found_changes_neither_the_edge_generated_id_nor_log_schema(): void
    {
        $log = Log::spy();
        $edgeId = str_repeat('b', 32);
        $this->withServerVariables([
            'PORTAL_REQUEST_ID' => $edgeId,
            'REQUEST_TIME_FLOAT' => microtime(true) - 0.05,
        ])->withHeaders(['X-Request-ID' => 'public-spoof-marker'])
            ->getJson('/api/v1/url-marker?secret=query-marker')
            ->assertNotFound()->assertHeader('X-Request-ID', $edgeId);

        $log->shouldHaveReceived('log')->once()->withArgs(
            fn (string $level, string $event, array $context): bool => $level === 'info'
                && $event === 'portal.http.request'
                && $context === [
                    'request_id' => $edgeId,
                    'method' => 'GET',
                    'route' => 'unmatched',
                    'route_template' => null,
                    'module' => 'api',
                    'status' => 404,
                    'duration_ms' => $context['duration_ms'] ?? null,
                    'error_message' => 'Route or resource not found.',
                ]
                && is_int($context['duration_ms'])
                && $context['duration_ms'] >= 40,
        );
    }

    public function test_rate_limit_status_keeps_retry_metadata_and_a_privacy_safe_log(): void
    {
        Route::get('/api/v1/rate-limit-fixture/{object}', static fn () => abort(429, 'Fixture detail', ['Retry-After' => '6']))
            ->name('tests.trace.rate_limit');
        $log = Log::spy();
        $id = str_repeat('3', 32);
        $this->withServerVariables(['PORTAL_REQUEST_ID' => $id, 'REQUEST_TIME_FLOAT' => 'not-a-timestamp'])
            ->getJson('/api/v1/rate-limit-fixture/fixture-user?query=fixture-marker')
            ->assertTooManyRequests()
            ->assertHeader('Retry-After', '6')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('X-Request-ID', $id);

        $log->shouldHaveReceived('log')->once()->with('info', 'portal.http.request', [
            'request_id' => $id,
            'method' => 'GET',
            'route' => 'tests.trace.rate_limit',
            'route_template' => '/api/v1/rate-limit-fixture/{object}',
            'module' => 'api',
            'status' => 429,
            'duration_ms' => null,
            'error_message' => 'Request rate limit exceeded.',
        ]);
    }

    public function test_api_database_failures_log_only_safe_metadata_and_the_response_request_id(): void
    {
        config(['app.debug' => false]);
        Route::get('/api/v1/database-log-fixture', static function (): never {
            throw new QueryException('sqlite', 'select ?', ['synthetic-sql-binding'], new PDOException('synthetic-driver-detail', 23000));
        })->name('tests.trace.database_failure');
        $log = Log::spy();

        $response = $this->withServerVariables(['REQUEST_TIME_FLOAT' => 'unavailable'])->getJson('/api/v1/database-log-fixture')
            ->assertInternalServerError()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertDontSee('synthetic-sql-binding')
            ->assertDontSee('synthetic-driver-detail');

        $id = $response->headers->get('X-Request-ID');
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{32}\z/', $id);
        $log->shouldHaveReceived('error')->once()->with('portal.http.database_failure', [
            'request_id' => $id,
            'method' => 'GET',
            'route' => 'tests.trace.database_failure',
            'route_template' => '/api/v1/database-log-fixture',
            'module' => 'api',
            'status' => 500,
            'duration_ms' => null,
            'exception_kind' => 'database',
            'error_message' => 'Database operation failed: integrity constraint violation.',
            'sqlstate' => '23000',
        ]);
        $log->shouldHaveReceived('error')->once();
    }

    public function test_exception_responses_are_correlated_using_only_the_matched_route_name(): void
    {
        Route::get('/api/v1/trace-fixture/{marker}', static fn () => abort(500))->name('tests.trace.failure');
        $log = Log::spy();

        $response = $this->withServerVariables(['PORTAL_REQUEST_ID' => "invalid\nmarker", 'REQUEST_TIME_FLOAT' => 'not-a-timestamp'])
            ->getJson('/api/v1/trace-fixture/private-marker')
            ->assertInternalServerError();
        $id = $response->headers->get('X-Request-ID');
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{32}\z/', $id);

        $log->shouldHaveReceived('error')->once()->with('portal.http.error', [
            'request_id' => $id,
            'method' => 'GET',
            'route' => 'tests.trace.failure',
            'route_template' => '/api/v1/trace-fixture/{marker}',
            'module' => 'api',
            'status' => 500,
            'duration_ms' => null,
            'exception_kind' => 'http',
            'error_message' => 'API request terminated with a server error.',
        ]);
        $log->shouldHaveReceived('log')->once()->with('warning', 'portal.http.request', [
            'request_id' => $id,
            'method' => 'GET',
            'route' => 'tests.trace.failure',
            'route_template' => '/api/v1/trace-fixture/{marker}',
            'module' => 'api',
            'status' => 500,
            'duration_ms' => null,
            'error_message' => 'API request failed on the server.',
        ]);
    }

    public function test_production_log_channel_writes_parseable_json_without_raw_request_data(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'portal-log-');
        $this->assertIsString($file);

        try {
            config([
                'logging.default' => 'stderr_json',
                'logging.channels.stderr_json.handler_with.stream' => $file,
            ]);
            Route::get('/api/v1/log-fixture/{user}', static function (): never {
                throw new RuntimeException('private-exception-text');
            })->name('api.v1.portal.users.log-fixture');

            $response = $this->getJson('/api/v1/log-fixture/private-user?token=private-token')->assertInternalServerError();
            $lines = file($file, FILE_IGNORE_NEW_LINES);
            $this->assertIsArray($lines);
            $this->assertCount(2, $lines);
            foreach ($lines as $line) {
                $this->assertStringNotContainsString('private-', $line);
                $record = json_decode($line, true, flags: JSON_THROW_ON_ERROR);
                $this->assertSame('/api/v1/log-fixture/{user}', $record['context']['route_template']);
                $this->assertSame('users', $record['context']['module']);
                $this->assertSame($response->headers->get('X-Request-ID'), $record['context']['request_id']);
                $this->assertNotEmpty($record['datetime']);
                $this->assertNotEmpty($record['context']['error_message']);
            }
        } finally {
            unlink($file);
        }
    }

    public function test_access_catalog_request_is_classified_as_access_without_renaming_the_route(): void
    {
        $log = Log::spy();

        $this->getJson('/api/v1/access-catalog')->assertUnauthorized();

        $log->shouldHaveReceived('log')->once()->withArgs(
            fn (string $level, string $event, array $context): bool => $event === 'portal.http.request'
                && $context['route'] === 'api.v1.portal.access-catalog'
                && $context['route_template'] === '/api/v1/access-catalog'
                && $context['module'] === 'access'
                && $context['status'] === 401,
        );
    }

    #[DataProvider('requestModuleCases')]
    public function test_module_follows_named_operation_not_nesting_or_route_identifiers(string $name, string $module): void
    {
        Route::get('/api/v1/module-trace-fixture/{team}/{user}', static fn () => response()->noContent())->name($name);
        $log = Log::spy();

        $this->getJson('/api/v1/module-trace-fixture/private-team/private-user?private-query=value')
            ->assertNoContent();
        $log->shouldHaveReceived('log')->once()->withArgs(
            fn (string $level, string $event, array $context): bool => $event === 'portal.http.request'
                && $context['route'] === $name
                && $context['route_template'] === '/api/v1/module-trace-fixture/{team}/{user}'
                && $context['module'] === $module
                && ! str_contains(json_encode($context, JSON_THROW_ON_ERROR), 'private-'),
        );
    }

    /** @return array<string, array{string, string}> */
    public static function requestModuleCases(): array
    {
        return [
            'team assignment reads' => ['api.v1.teams.users.role-assignment.index', 'access'],
            'team assignment changes' => ['api.v1.teams.users.role-assignment.update', 'access'],
            'instance assignment reads' => ['api.v1.portal.users.custom-roles.index', 'access'],
            'instance assignment changes' => ['api.v1.portal.users.custom-roles.update', 'access'],
            'team directory' => ['api.v1.teams.users.index', 'users'],
            'team activity' => ['api.v1.teams.activity.index', 'activity'],
            'audit trail' => ['api.v1.teams.audit-trail.index', 'audit'],
            'client error' => ['api.v1.portal.client-errors.store', 'telemetry'],
        ];
    }

    public function test_queue_context_carries_the_edge_id_and_clears_for_an_unrelated_job(): void
    {
        $edgeId = str_repeat('e', 32);
        $context = null;
        Event::listen(static function (JobProcessing $event) use (&$context): void {
            $context = $event->job->payload()['illuminate:log:context'] ?? null;
        });
        Route::post('/api/v1/queue-trace-fixture', static function () {
            app('queue')->connection('sync')->push(static fn () => null);

            return response()->noContent();
        })->name('api.v1.portal.notifications.trace-fixture');

        $this->withServerVariables(['PORTAL_REQUEST_ID' => $edgeId])
            ->postJson('/api/v1/queue-trace-fixture', ['secret' => 'payload-marker'])
            ->assertNoContent()->assertHeader('X-Request-ID', $edgeId);
        $this->assertFalse(Context::has('request_id'));
        $this->assertSame(['data' => ['request_id' => serialize($edgeId)], 'hidden' => []], $context);

        $correlatedJob = $this->mock(Job::class);
        $correlatedJob->shouldReceive('payload')->twice()->andReturn(['illuminate:log:context' => $context]);
        Event::dispatch(new JobProcessing('test', $correlatedJob));
        $this->assertSame($edgeId, Context::get('request_id'));

        $unrelatedJob = $this->mock(Job::class);
        $unrelatedJob->shouldReceive('payload')->twice()->andReturn([]);
        Event::dispatch(new JobProcessing('test', $unrelatedJob));
        $this->assertFalse(Context::has('request_id'));
    }

    public function test_unhandled_api_failure_does_not_log_raw_exception_data(): void
    {
        config(['app.debug' => false]);
        Route::post('/api/v1/exception-log-fixture/{marker}', static function (): never {
            throw new RuntimeException('synthetic-secret-message');
        })->name('api.v1.portal.notifications.exception-fixture');
        $log = Log::spy();

        $response = $this->withServerVariables(['REQUEST_TIME_FLOAT' => 'unavailable'])->postJson('/api/v1/exception-log-fixture/raw-path?param=raw-query', ['secret' => 'raw-body'])
            ->assertInternalServerError()->assertDontSee('synthetic-secret-message');

        $log->shouldHaveReceived('error')->once()->with('portal.http.error', [
            'request_id' => $response->headers->get('X-Request-ID'),
            'method' => 'POST',
            'route' => 'api.v1.portal.notifications.exception-fixture',
            'route_template' => '/api/v1/exception-log-fixture/{marker}',
            'module' => 'notifications',
            'status' => 500,
            'duration_ms' => null,
            'exception_kind' => 'runtime',
            'error_message' => 'API runtime operation failed.',
        ]);
        $log->shouldHaveReceived('error')->once();
    }
}

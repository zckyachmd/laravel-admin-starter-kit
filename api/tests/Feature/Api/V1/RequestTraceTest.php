<?php

namespace Tests\Feature\Api\V1;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use PDOException;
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
                    'status' => 404,
                    'duration_ms' => $context['duration_ms'] ?? null,
                ]
                && is_int($context['duration_ms'])
                && $context['duration_ms'] >= 40,
        );
    }

    public function test_api_database_failures_log_only_safe_metadata_and_the_response_request_id(): void
    {
        config(['app.debug' => false]);
        Route::get('/api/v1/database-log-fixture', static function (): never {
            throw new QueryException('sqlite', 'select ?', ['synthetic-sql-binding'], new PDOException('synthetic-driver-detail', 23000));
        })->name('tests.trace.database_failure');
        $log = Log::spy();

        $response = $this->getJson('/api/v1/database-log-fixture')
            ->assertInternalServerError()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertDontSee('synthetic-sql-binding')
            ->assertDontSee('synthetic-driver-detail');

        $id = $response->headers->get('X-Request-ID');
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{32}\z/', $id);
        $log->shouldHaveReceived('error')->once()->with('portal.http.database_failure', [
            'request_id' => $id,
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

        $log->shouldHaveReceived('log')->once()->with('warning', 'portal.http.request', [
            'request_id' => $id,
            'method' => 'GET',
            'route' => 'tests.trace.failure',
            'status' => 500,
            'duration_ms' => null,
        ]);
    }
}

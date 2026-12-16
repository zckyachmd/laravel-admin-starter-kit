<?php

namespace Tests\Feature\Api\V1\System;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class TeamRequestTelemetryTest extends TestCase
{
    public function test_team_route_names_use_allowlisted_module_labels(): void
    {
        Log::spy();
        foreach ([
            'activity.index' => 'activity', 'audit-trail.index' => 'audit',
            'users.index' => 'users', 'roles.index' => 'access',
            'access-requests.index' => 'access', 'notifications.index' => 'notifications',
            'unknown.index' => 'api',
        ] as $suffix => $module) {
            $name = 'api.v1.teams.'.$suffix;
            Route::get('/api/telemetry-test/'.$suffix, static fn () => response()->noContent())->name($name);
            $this->getJson('/api/telemetry-test/'.$suffix.'?private=not-in-log')->assertNoContent();
            Log::shouldHaveReceived('log')->withArgs(static fn (string $level, string $event, array $context): bool => $level === 'info'
                && $event === 'portal.http.request' && $context['route'] === $name && $context['module'] === $module
                && $context['route_template'] === '/api/telemetry-test/'.$suffix)->once();
        }
    }
}

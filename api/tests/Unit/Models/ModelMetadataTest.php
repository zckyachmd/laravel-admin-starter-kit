<?php

namespace Tests\Unit\Models;

use App\Models\AuditLog;
use App\Models\Team;
use App\Models\User;
use App\Models\UserAccessRequest;
use App\Models\WebPushSubscription;
use Illuminate\Support\Facades\Hash;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

final class ModelMetadataTest extends TestCase
{
    public function test_user_allowlist_casts_and_secret_visibility_do_not_change(): void
    {
        $user = new User(['name' => 'Example user', 'email' => 'fixture@example.test', 'password' => 'fixture-secret', 'is_admin' => true]);
        $this->assertSame(['name', 'email', 'password'], $user->getFillable());
        $this->assertFalse($user->isFillable('is_admin'));
        $this->assertFalse($user->isFillable('is_disabled'));
        $this->assertFalse($user->isFillable('requires_setup'));
        $this->assertArrayNotHasKey('is_admin', $user->getAttributes());
        $this->assertTrue(Hash::check('fixture-secret', $user->password));
        $user->forceFill(['is_admin' => 1, 'remember_token' => 'fixture-token', 'two_factor_secret' => 'fixture-mfa',
            'two_factor_recovery_codes' => 'fixture-recovery', 'two_factor_confirmed_at' => now()]);
        $this->assertTrue($user->is_admin);
        $this->assertSame([], array_intersect(
            ['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'two_factor_confirmed_at', 'avatar_key'],
            array_keys($user->toArray()),
        ));
        $this->assertSame('team_memberships', $user->teams()->getTable());
        $this->assertSame('team_memberships', (new Team)->members()->getTable());
    }

    public function test_push_metadata_preserves_encryption_fillable_and_json_redaction(): void
    {
        $device = new WebPushSubscription([
            'user_id' => 7,
            'endpoint_hash' => 'fixture-hash',
            'endpoint' => 'fixture-endpoint',
            'p256dh' => 'fixture-p256dh',
            'auth' => 'fixture-auth',
            'vapid_fingerprint' => 'fixture-fingerprint',
            'expires_at' => '2026-12-16 00:00:00',
        ]);
        $this->assertSame(['user_id', 'endpoint_hash', 'endpoint', 'p256dh', 'auth', 'vapid_fingerprint', 'expires_at'], $device->getFillable());
        $this->assertSame(['user_id', 'expires_at'], array_keys($device->jsonSerialize()));
        foreach (['endpoint', 'p256dh', 'auth'] as $attribute) {
            $this->assertSame('fixture-'.$attribute, $device->getAttribute($attribute));
            $this->assertNotSame('fixture-'.$attribute, $device->getAttributes()[$attribute]);
        }
        $this->assertSame('immutable_datetime', $device->getCasts()['expires_at']);
    }

    public function test_table_and_timestamp_attributes_keep_vendor_and_application_defaults_separate(): void
    {
        $audit = new AuditLog;
        $this->assertSame('audit_log', $audit->getTable());
        $this->assertSame('audit_log', $audit->newInstance()->getTable());
        $this->assertSame('activity_log', (new Activity)->getTable());
        $this->assertTrue($audit->usesTimestamps());
        $request = new UserAccessRequest;
        $this->assertSame('user_access_requests', $request->getTable());
        $this->assertFalse($request->usesTimestamps());
        $this->assertSame('datetime', $request->getCasts()['requested_at']);
        $this->assertSame('datetime', $request->getCasts()['resolved_at']);
        $this->assertSame('team_id', $request->team()->getForeignKeyName());
        $this->assertSame('user_id', $request->user()->getForeignKeyName());
    }
}

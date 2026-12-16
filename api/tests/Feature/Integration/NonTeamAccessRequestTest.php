<?php

namespace Tests\Feature\Integration;

use App\Actions\Access\ManageUserAccessRequests;
use App\Models\User;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\PreserveGlobalState;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class NonTeamAccessRequestTest extends TestCase
{
    use FreshPermissionSchema;

    // Eloquent caches a model's guardable column names for the process lifetime.
    // An instance-only installation must not prime later team-schema fixtures.
    #[RunInSeparateProcess]
    #[PreserveGlobalState(false)]
    public function test_roleless_user_can_request_instance_access_without_team_storage(): void
    {
        config(['permission.teams' => false, 'auth.access.team_requests_allowed' => true]);
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $account = User::factory()->create();

        $requests = app(ManageUserAccessRequests::class);
        $this->assertFalse(Schema::hasTable('team_memberships'));
        $this->assertSame('eligible', $requests->requestEligibility($account));

        try {
            $requests->submit($account, 'Invalid team target', [1]);
            $this->fail('Teams mode is not installed.');
        } catch (HttpException $error) {
            $this->assertSame(404, $error->getStatusCode());
        }

        [$entry] = $requests->submit($account, 'Instance access');
        $this->assertNull($entry->team_id);
        $this->assertSame($account->id, $entry->user_id);
    }
}

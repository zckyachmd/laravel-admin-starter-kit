<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\ManageTeamLifecycle;
use App\Actions\Users\ChangeUserStatus;
use App\Models\User;
use Illuminate\Support\Facades\Session;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamGlobalAccountStatusTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_owner_of_two_teams_can_only_be_disabled_after_both_have_replacements(): void
    {
        config([
            'permission.teams' => true, 'session.driver' => 'database', 'session.connection' => null, 'session.table' => 'sessions',
        ]);
        $this->migratePermissionSchema();
        Session::forgetDrivers();
        $actor = $this->createPortalAdmin();
        $target = User::factory()->create(['remember_token' => 'keep-on-rejection']);
        $replacement = User::factory()->create();
        $other = User::factory()->create();

        $maintenance = app()->maintenanceMode();
        $maintenance->activate([]);
        try {
            $lifecycle = app(ManageTeamLifecycle::class);
            $team = $lifecycle->create('design', 'Design', $target->id);
            $second = $lifecycle->create('support', 'Support', $target->id);
            $archived = $lifecycle->create('historical', 'Historical', $target->id);
            $lifecycle->archive($archived);
            $lifecycle->appoint($team, $replacement->id);
            $unaffected = $lifecycle->create('other', 'Unrelated', $other->id);
            $target->teams()->attach($unaffected);

            try {
                app(ChangeUserStatus::class)->handle($actor->id, $target->id, true, 0, 'fixture-only', 'policy', 'Synthetic account status proof.');
                $this->fail('The last active Admin of Support must be protected.');
            } catch (HttpException $error) {
                $this->assertSame(409, $error->getStatusCode());
            }

            $this->assertFalse($target->refresh()->is_disabled);
            $this->assertSame('keep-on-rejection', $target->remember_token);
            $this->assertDatabaseMissing('audit_log', ['event' => 'user_status_changed', 'subject_id' => $target->id]);

            $lifecycle->appoint($second, $replacement->id);
            $replacement->forceFill(['requires_setup' => true])->save();
            try {
                app(ChangeUserStatus::class)->handle($actor->id, $target->id, true, 0, 'fixture-only', 'policy', 'Synthetic account status proof.');
                $this->fail('An incomplete replacement must not count as an Admin.');
            } catch (HttpException $error) {
                $this->assertSame(409, $error->getStatusCode());
            }

            $replacement->forceFill(['requires_setup' => false])->save();
            $other->forceFill(['is_disabled' => true])->save();
            $result = app(ChangeUserStatus::class)->handle($actor->id, $target->id, true, 0, 'fixture-only', 'policy', 'Synthetic account status proof.');
            $this->assertTrue($result->is_disabled);
            $this->assertNull($result->remember_token);
            $this->assertDatabaseHas('audit_log', ['event' => 'user_status_changed', 'subject_id' => $target->id, 'team_id' => null]);
            $this->assertDatabaseHas('audit_log', ['event' => 'team_archived', 'properties->team_id' => $archived, 'team_id' => null]);
        } finally {
            $maintenance->deactivate();
        }
    }
}

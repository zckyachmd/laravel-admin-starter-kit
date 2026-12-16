<?php

namespace App\Console\Commands;

use App\Actions\Teams\ManageTeamLifecycle;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Database\UniqueConstraintViolationException;

final class ManageTeams extends Command
{
    protected $signature = 'team:manage {action : create, appoint, or archive}
        {--team-id= : Existing numeric team ID}
        {--slug= : New team slug}
        {--name= : New team display name}
        {--admin-id= : Numeric user ID to appoint as Admin}';

    protected $description = 'Manage team lifecycle from the deployment console during maintenance';

    public function handle(ManageTeamLifecycle $teams): int
    {
        try {
            match ($this->argument('action')) {
                'create' => $this->info('Created team #'.$teams->create((string) $this->option('slug'), (string) $this->option('name'), $this->id('admin-id'))),
                'appoint' => $teams->appoint($this->id('team-id'), $this->id('admin-id')),
                'archive' => $teams->archive($this->id('team-id')),
                default => throw new DomainException('Choose create, appoint, or archive.'),
            };
        } catch (DomainException $error) {
            $this->error($error->getMessage());

            return self::FAILURE;
        } catch (UniqueConstraintViolationException) {
            $this->error('The operation conflicts with existing team data.');

            return self::FAILURE;
        }

        return self::SUCCESS;
    }

    private function id(string $option): int
    {
        $id = filter_var($this->option($option), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if (! is_int($id)) {
            throw new DomainException('--'.$option.' must be a positive integer.');
        }

        return $id;
    }
}

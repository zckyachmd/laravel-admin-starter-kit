<?php

namespace App\Console\Commands\Users;

use App\Actions\Auth\GrantAdminRole;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Throwable;

final class GrantAdmin extends Command
{
    protected $signature = 'user:grant-admin';

    protected $description = 'Grant Admin to one fully set up Member from a drained deployment console';

    public function handle(GrantAdminRole $grant): int
    {
        if (! $this->input->isInteractive()) {
            $this->error('This command requires an interactive deployment console.');

            return self::FAILURE;
        }
        if (! app()->isDownForMaintenance()) {
            $this->error('Put the portal into maintenance mode and drain requests before granting Admin.');

            return self::FAILURE;
        }

        $actor = Str::lower(trim((string) $this->ask('Existing enabled Admin email')));
        $target = Str::lower(trim((string) $this->ask('Member email to promote')));
        $validator = Validator::make(compact('actor', 'target'), [
            'actor' => config('auth.account.email_rules'),
            'target' => [...config('auth.account.email_rules'), 'different:actor'],
        ]);
        if ($validator->fails()) {
            $this->error('Enter two different valid email addresses.');

            return self::FAILURE;
        }

        if (! $this->confirm("Confirm that portal requests are drained and grant Admin to {$target}? Their sessions will end.")) {
            $this->info('Admin grant canceled.');

            return self::FAILURE;
        }

        try {
            $password = $this->secret('Existing Admin password', false);
            if (! is_string($password)) {
                $this->error('The existing Admin credentials could not be verified.');

                return self::FAILURE;
            }

            $code = null;
            if ($grant->needsAuthenticatorCode($actor, $password)) {
                $answer = $this->secret('Existing Admin authenticator code', false);
                if (! is_string($answer)) {
                    $this->error('The existing Admin authenticator code is required.');

                    return self::FAILURE;
                }
                $code = $answer;
            }

            $grant($actor, $target, $password, $code);
        } catch (DomainException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        } catch (Throwable) {
            $this->error('Could not complete or confirm the Admin grant. Check the account and audit before retrying.');

            return self::FAILURE;
        }

        $this->info('Admin role granted; saved sessions were revoked and the grant was recorded.');

        return self::SUCCESS;
    }
}

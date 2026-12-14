<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ProvisionFirstAdmin extends Command
{
    protected $signature = 'identity:provision-first-admin';

    protected $description = 'Create the first admin in an empty installation';

    public function handle(): int
    {
        $hasUsers = User::query()->exists();

        if (DB::table('first_admin_claims')->exists()) {
            $this->info('First admin was already provisioned.');

            return self::SUCCESS;
        }

        if ($hasUsers) {
            $this->error('First-admin setup requires an empty users table.');

            return self::FAILURE;
        }

        if (! $this->input->isInteractive()) {
            $this->error('First-admin setup requires an interactive terminal.');

            return self::FAILURE;
        }

        $name = trim((string) $this->ask('Admin name'));
        $email = Str::lower(trim((string) $this->ask('Admin email')));
        $password = $this->secret('Admin password (at least 16 characters)', false);
        $confirmation = $this->secret('Confirm admin password', false);

        $validator = Validator::make(compact('name', 'email', 'password'), [
            'name' => 'required|string|max:255',
            'email' => 'required|email:rfc|max:255',
            'password' => 'required|string|min:16',
        ]);

        if ($validator->fails() || ! is_string($password) || strlen($password) > 72
            || str_contains($password, "\0") || $password !== $confirmation) {
            $this->error('Invalid name, email, or password. Use a matching password of 16 or more characters and at most 72 bytes.');

            return self::FAILURE;
        }

        $created = DB::transaction(function () use ($name, $email, $password): ?bool {
            try {
                DB::table('first_admin_claims')->insert(['id' => 1]);
            } catch (UniqueConstraintViolationException) {
                return false;
            }

            $user = new User(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
            $user->is_admin = true;

            if (! $user->save()) {
                DB::table('first_admin_claims')->where('id', 1)->delete();

                return null;
            }

            return true;
        });

        if ($created === null) {
            $this->error('First-admin creation was cancelled.');

            return self::FAILURE;
        }

        $this->info($created ? 'First admin provisioned.' : 'First admin was already provisioned.');

        return self::SUCCESS;
    }
}

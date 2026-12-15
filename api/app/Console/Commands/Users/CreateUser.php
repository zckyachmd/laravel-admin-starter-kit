<?php

namespace App\Console\Commands\Users;

use App\Actions\Users\CreateConsoleUser;
use App\Auth\SensitiveActionProof;
use App\Models\User;
use App\Rules\BcryptPassword;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Throwable;

final class CreateUser extends Command
{
    protected $signature = 'user:create
        {--first-admin : Claim the initial Admin on a fresh installation}
        {--force : Allow this command in production}';

    protected $description = 'Create an audited Member or initialize the first Admin from the deployment console';

    public function handle(CreateConsoleUser $creator, SensitiveActionProof $proof): int
    {
        $firstAdmin = $this->option('first-admin') === true;
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Creating a user in production requires --force.');

            return self::FAILURE;
        }
        if (! Schema::hasTable('console_user_creation_audits')) {
            $this->error('Migrate the application database before creating an account.');

            return self::FAILURE;
        }

        if ($firstAdmin && DB::table('first_admin_claims')->where('id', 1)->exists()) {
            $this->info('First admin was already provisioned.');

            return self::SUCCESS;
        }
        if ($firstAdmin && User::query()->exists()) {
            $this->error('First-admin setup requires an empty users table.');

            return self::FAILURE;
        }
        if (! $this->input->isInteractive()) {
            $this->error($firstAdmin ? 'First-admin setup requires an interactive terminal.' : 'Member creation requires an interactive deployment console.');

            return self::FAILURE;
        }
        if (! $firstAdmin && ! app()->isDownForMaintenance()) {
            $this->error('Put the portal into maintenance mode and drain requests before creating a Member.');

            return self::FAILURE;
        }

        $label = $firstAdmin ? 'Admin' : 'Member';
        $name = trim((string) $this->ask("{$label} name"));
        $email = Str::lower(trim((string) $this->ask("{$label} email")));
        $minimum = (int) config('auth.account.password_min_length');
        $password = $this->secret("{$label} password (at least {$minimum} characters)", false);
        $confirmation = $this->secret('Confirm '.Str::lower($label).' password', false);
        $validator = Validator::make(compact('name', 'email', 'password') + ['password_confirmation' => $confirmation], [
            'name' => 'required|string|max:255',
            'email' => config('auth.account.email_rules'),
            'password' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults(), 'confirmed'],
        ]);
        if ($validator->fails() || ! is_string($password)) {
            $this->error("Invalid name, email, or password. Use a matching password of {$minimum} or more characters and at most 72 bytes.");

            return self::FAILURE;
        }

        try {
            if ($firstAdmin) {
                $created = $creator->firstAdmin($name, $email, $password);
                $this->info($created ? 'First admin provisioned.' : 'First admin was already provisioned.');

                return self::SUCCESS;
            }

            return $this->createMember($creator, $proof, $name, $email, $password);
        } catch (DomainException $failure) {
            $this->error($failure->getMessage());
        } catch (ValidationException) {
            $this->error('The existing Admin credentials or authenticator could not be verified.');
        } catch (Throwable) {
            $this->error('Could not complete or confirm account creation. Check the account and audit before retrying.');
        }

        return self::FAILURE;
    }

    private function createMember(CreateConsoleUser $creator, SensitiveActionProof $proof, string $name, string $email, #[\SensitiveParameter] string $password): int
    {
        if (! $this->confirm("Confirm that portal requests are drained and create Member {$email}?")) {
            return self::FAILURE;
        }

        $actorEmail = Str::lower(trim((string) $this->ask('Existing enabled Admin email')));
        $actorPassword = $this->secret('Existing Admin password', false);
        $actor = User::query()->where('email', $actorEmail)->first();
        $valid = Validator::make(['password' => $actorPassword], ['password' => ['bail', 'required', 'string', new BcryptPassword]])->passes();
        if (! $valid || ! is_string($actorPassword) || $actor === null || $actor->requires_setup !== false
            || ! $actor->can('access-admin') || ! Hash::check($actorPassword, $actor->getAuthPassword())) {
            $this->error('The existing Admin credentials could not be verified.');

            return self::FAILURE;
        }

        $code = null;
        if ($proof->requiresAuthenticator($actor)) {
            $input = $this->secret('Existing Admin authenticator code', false);
            if (! is_string($input) || preg_match('/\A[0-9]{6}\z/D', $input) !== 1) {
                $this->error('Enter the existing Admin’s six-digit authenticator code.');

                return self::FAILURE;
            }
            $code = $input;
        }
        $creator->member($name, $email, $password, $actorEmail, $actorPassword, $code);
        $this->info('Member created and recorded without granting Portal access.');

        return self::SUCCESS;
    }
}

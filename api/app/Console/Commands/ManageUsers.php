<?php

namespace App\Console\Commands;

use App\Actions\Auth\GrantAdminRole;
use App\Actions\Users\CreateConsoleUser;
use App\Actions\Users\ResetUserTwoFactor;
use App\Models\User;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Installation\InstallationState;
use App\Platform\Installation\InstallerTerminal;
use App\Rules\AccountEmail;
use App\Rules\AccountUsername;
use App\Rules\BcryptPasswordInput;
use App\Rules\NewAccountPassword;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

final class ManageUsers extends Command
{
    protected $signature = 'user:manage
        {operation=create : create, assign-role, or reset-2fa}
        {--first-admin : Claim the initial Admin on a fresh installation}
        {--password-stdin : Read one initial Admin password from redirected standard input}
        {--platform-role= : Platform role to assign (super-admin or app-admin)}
        {--force : Allow this command in production}';

    protected $description = 'Manage user accounts from the authorized deployment console';

    public function handle(CreateConsoleUser $creator, SensitiveActionProof $proof, GrantAdminRole $grant, ResetUserTwoFactor $reset, InstallerTerminal $terminal): int
    {
        $operation = $this->argument('operation');
        if (! in_array($operation, ['create', 'assign-role', 'reset-2fa'], true)) {
            $this->error('Choose create, assign-role, or reset-2fa.');

            return self::FAILURE;
        }
        if ($operation !== 'create' && $this->option('first-admin')) {
            $this->error('--first-admin is only available with create.');

            return self::FAILURE;
        }
        if ($this->option('password-stdin') && ($operation !== 'create' || ! $this->option('first-admin'))) {
            $this->error('--password-stdin is only available for first-admin setup.');

            return self::FAILURE;
        }
        if ($operation !== 'assign-role' && $this->option('platform-role') !== null) {
            $this->error('--platform-role is only available with assign-role.');

            return self::FAILURE;
        }
        if ($operation !== 'create') {
            return $operation === 'assign-role' ? $this->assignRole($grant) : $this->resetTwoFactor($reset);
        }

        return $this->createAccount($creator, $proof, $terminal);
    }

    private function createAccount(CreateConsoleUser $creator, SensitiveActionProof $proof, InstallerTerminal $terminal): int
    {
        $firstAdmin = $this->option('first-admin') === true;
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Creating a user in production requires --force.');

            return self::FAILURE;
        }
        if (! Schema::hasTable('audit_log') || ! Schema::hasColumn('users', 'username')) {
            $this->error('Migrate the application database before creating an account.');

            return self::FAILURE;
        }

        if ($firstAdmin && InstallationState::query()->exists()) {
            $this->info('First admin was already provisioned.');

            return self::SUCCESS;
        }
        if ($firstAdmin && User::query()->exists()) {
            $this->error('First-admin setup requires an empty users table.');

            return self::FAILURE;
        }
        $stdin = $firstAdmin && $this->option('password-stdin') === true;
        if ($stdin && $this->input->isInteractive()) {
            $this->error('--password-stdin requires --no-interaction.');

            return self::FAILURE;
        }
        if (! $this->input->isInteractive() && ! $stdin) {
            $this->error($firstAdmin ? 'First-admin setup requires an interactive terminal or explicit --password-stdin.' : 'Member creation requires an interactive deployment console.');

            return self::FAILURE;
        }
        if (! $firstAdmin && ! app()->isDownForMaintenance()) {
            $this->error('Put the portal into maintenance mode and drain requests before creating a Member.');

            return self::FAILURE;
        }

        $label = $firstAdmin ? 'Admin' : 'Member';
        $defaultName = $firstAdmin ? (string) config('installation.admin_name') : null;
        $defaultEmail = $firstAdmin ? (string) config('installation.admin_email') : null;
        $defaultUsername = $firstAdmin ? (string) config('installation.admin_username') : null;
        $name = trim((string) ($stdin ? $defaultName : $this->ask("{$label} name", $defaultName ?: null)));
        $email = Str::lower(trim((string) ($stdin ? $defaultEmail : $this->ask("{$label} email", $defaultEmail ?: null))));
        $username = AccountUsername::normalize((string) ($stdin ? $defaultUsername
            : $this->ask("{$label} username (optional)", $defaultUsername ?: null)));
        if ($username !== '' && Validator::make(['username' => $username], ['username' => AccountUsername::rules()])->fails()) {
            $this->error('Invalid username. Use 3–32 ASCII letters, numbers, dots, underscores, or hyphens, starting with a letter or number.');

            return self::FAILURE;
        }
        $username = $username === '' ? null : $username;
        $minimum = NewAccountPassword::MIN_LENGTH;
        if ($stdin && Validator::make(compact('name', 'email'), ['name' => 'required|string|max:255', 'email' => AccountEmail::rules()])->fails()) {
            $this->error('Invalid name or email. Set valid bootstrap defaults or correct the prompt values.');

            return self::FAILURE;
        }

        $generated = $firstAdmin && ! $stdin && ! $this->output->isQuiet() && $terminal->canRevealGeneratedPassword()
            && $this->confirm('Generate a password and show it once on this terminal?', true);
        try {
            if ($stdin || $generated) {
                $password = $stdin ? $terminal->readPasswordFromStdin() : $terminal->generatePassword();
                $confirmation = $password;
            } else {
                $password = $this->secret("{$label} password (at least {$minimum} characters)", false);
                $confirmation = $this->secret('Confirm '.Str::lower($label).' password', false);
            }
        } catch (DomainException $failure) {
            $this->error($failure->getMessage());

            return self::FAILURE;
        }

        $validator = Validator::make(compact('name', 'email', 'password') + ['password_confirmation' => $confirmation], [
            'name' => 'required|string|max:255',
            'email' => AccountEmail::rules(),
            'password' => NewAccountPassword::inputRules(confirmed: true),
        ]);
        if ($validator->fails() || ! is_string($password)) {
            $this->error("Invalid name, email, or password. Use a matching password of {$minimum} or more characters and at most 72 bytes.");

            return self::FAILURE;
        }

        try {
            if ($firstAdmin) {
                $created = $creator->firstAdmin($name, $email, $password, $username);
                $this->info($created ? 'First admin provisioned.' : 'First admin was already provisioned.');
                if ($created && $generated) {
                    $this->warn('Save this initial password in your password manager now. It will not be shown again.');
                    $this->line($password);
                }

                return self::SUCCESS;
            }

            return $this->createMember($creator, $proof, $name, $email, $password, $username);
        } catch (DomainException $failure) {
            $this->error($failure->getMessage());
        } catch (ValidationException) {
            $this->error('The existing Admin credentials or authenticator could not be verified.');
        } catch (Throwable) {
            $this->error('Could not complete or confirm account creation. Check the account and audit before retrying.');
        }

        return self::FAILURE;
    }

    private function createMember(CreateConsoleUser $creator, SensitiveActionProof $proof, string $name, string $email, #[\SensitiveParameter] string $password, ?string $username): int
    {
        if (! $this->confirm("Confirm that portal requests are drained and create Member {$email}?")) {
            return self::FAILURE;
        }

        $actorEmail = Str::lower(trim((string) $this->ask('Existing enabled Admin email')));
        $actorPassword = $this->secret('Existing Admin password', false);
        $actor = User::query()->where('email', $actorEmail)->first();
        $valid = Validator::make(['password' => $actorPassword], ['password' => BcryptPasswordInput::rules()])->passes();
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
        $creator->member($name, $email, $password, $actorEmail, $actorPassword, $code, $username);
        $this->info('Member created and recorded without granting Portal access.');

        return self::SUCCESS;
    }

    private function assignRole(GrantAdminRole $grant): int
    {
        $role = $this->option('platform-role') ?? PlatformRoles::SUPER_ADMIN;
        if (! in_array($role, [PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN], true)) {
            $this->error('Choose super-admin or app-admin.');

            return self::FAILURE;
        }

        if (! $this->input->isInteractive()) {
            $this->error('This command requires an interactive deployment console.');

            return self::FAILURE;
        }
        if (! app()->isDownForMaintenance()) {
            $this->error('Put the portal into maintenance mode and drain requests before granting Admin.');

            return self::FAILURE;
        }

        $actor = Str::lower(trim((string) $this->ask('Existing enabled Super Admin email')));
        $target = Str::lower(trim((string) $this->ask('Member email to promote')));
        $validator = Validator::make(compact('actor', 'target'), [
            'actor' => AccountEmail::rules(),
            'target' => [...AccountEmail::rules(), 'different:actor'],
        ]);
        if ($validator->fails()) {
            $this->error('Enter two different valid email addresses.');

            return self::FAILURE;
        }

        $label = $role === PlatformRoles::APP_ADMIN ? 'App Admin' : 'Super Admin';
        if (! $this->confirm("Confirm that portal requests are drained and grant {$label} to {$target}? Their sessions will end.")) {
            $this->info('Admin grant canceled.');

            return self::FAILURE;
        }

        try {
            $password = $this->secret('Existing Super Admin password', false);
            if (! is_string($password)) {
                $this->error('The existing Admin credentials could not be verified.');

                return self::FAILURE;
            }

            $code = null;
            if ($grant->needsAuthenticatorCode($actor, $password)) {
                $answer = $this->secret('Existing Super Admin authenticator code', false);
                if (! is_string($answer)) {
                    $this->error('The existing Admin authenticator code is required.');

                    return self::FAILURE;
                }
                $code = $answer;
            }

            $grant($actor, $target, $password, $code, $role);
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

    private function resetTwoFactor(ResetUserTwoFactor $reset): int
    {
        if (! $this->input->isInteractive() || ! app()->isDownForMaintenance()) {
            $this->error('Use an interactive deployment console and drain the portal in maintenance mode.');

            return self::FAILURE;
        }

        $actor = Str::lower(trim((string) $this->ask('Existing enabled Admin email')));
        $target = Str::lower(trim((string) $this->ask('Account email to reset')));
        if (Validator::make(compact('actor', 'target'), [
            'actor' => AccountEmail::rules(),
            'target' => [...AccountEmail::rules(), 'different:actor'],
        ])->fails()) {
            $this->error('Enter two different valid email addresses.');

            return self::FAILURE;
        }
        if (! $this->confirm("Reset the authenticator for {$target}? Their sessions, passkeys and recovery codes will be revoked.")) {
            $this->info('Authenticator reset canceled.');

            return self::FAILURE;
        }

        try {
            $password = $this->secret('Existing Admin password', false);
            $code = $this->secret('Existing Admin authenticator code', false);
            if (! is_string($password) || ! is_string($code)) {
                throw new DomainException('The existing Admin password and authenticator code are required.');
            }
            $reset($actor, $target, $password, $code);
        } catch (DomainException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        } catch (ValidationException) {
            $this->error('The existing Admin credentials or fresh authenticator code could not be verified.');

            return self::FAILURE;
        } catch (Throwable) {
            $this->error('Could not complete or confirm the authenticator reset. Check the account and audit before retrying.');

            return self::FAILURE;
        }

        $this->info('Authenticator reset recorded. The target must sign in again and enroll a new authenticator.');

        return self::SUCCESS;
    }
}

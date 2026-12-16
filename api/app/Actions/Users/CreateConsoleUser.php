<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Installation\InstallationState;
use App\Rules\BcryptPasswordInput;
use DomainException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use SensitiveParameter;

final class CreateConsoleUser
{
    public function firstAdmin(string $name, string $email, #[SensitiveParameter] string $password, ?string $username = null): bool
    {
        $this->requireConsole();
        $teams = config('permission.teams');
        if (! is_bool($teams)) {
            throw new DomainException('The application must configure permission.teams as a boolean before installation.');
        }

        $pivot = config('permission.table_names.model_has_roles');
        if (! Schema::hasTable($pivot) || Schema::hasColumn($pivot, config('permission.column_names.team_foreign_key')) !== $teams) {
            throw new DomainException('The migrated permission schema does not match permission.teams. Restore the original application configuration.');
        }

        return DB::transaction(function () use ($name, $email, $password, $username, $teams): bool {
            try {
                InstallationState::create($teams);
            } catch (UniqueConstraintViolationException) {
                $saved = InstallationState::read(lock: true)?->permission_teams;
                if (! in_array($saved, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
                    throw new DomainException('The installed permission.teams mode cannot be changed.');
                }

                return false;
            }

            if (User::query()->exists()) {
                throw new DomainException('First-admin setup requires an empty users table.');
            }

            $user = $this->create($name, $email, $password, firstAdmin: true, username: $username);
            $this->audit($user, null);

            return true;
        });
    }

    public function member(
        string $name,
        string $email,
        #[SensitiveParameter] string $password,
        string $actorEmail,
        #[SensitiveParameter] string $actorPassword,
        #[SensitiveParameter] ?string $code,
        ?string $username = null,
    ): void {
        $this->requireConsole();
        if (! app()->isDownForMaintenance()) {
            throw new DomainException('Put the portal into maintenance mode and drain requests before creating a Member.');
        }

        try {
            DB::transaction(function () use ($name, $email, $password, $actorEmail, $actorPassword, $code, $username): void {
                $actor = User::query()->where('email', $actorEmail)->lockForUpdate()->first();
                if ($actor === null || $actor->requires_setup !== false || ! app(PortalPermissions::class)->isSuperAdmin($actor)
                    || Validator::make(['password' => $actorPassword], ['password' => BcryptPasswordInput::rules()])->fails()
                    || ($code !== null && preg_match('/\A[0-9]{6}\z/D', $code) !== 1)) {
                    throw new DomainException('The existing Admin credentials could not be verified.');
                }
                if (InstallationState::read(lock: true) === null) {
                    throw new DomainException('Complete the first-admin installation before creating a Member.');
                }

                app(SensitiveActionProof::class)->verify($actor, $actorPassword, $code);

                $user = $this->create($name, $email, $password, firstAdmin: false, username: $username);
                // A new Workspace account can request access until explicitly enrolled.
                if (config('permission.teams') !== true || config('auth.access.team_workspace_enabled') !== true) {
                    app(PortalPermissions::class)->syncAccountAccess($user);
                }
                $this->audit($user, $actor);
            });
        } catch (UniqueConstraintViolationException) {
            if (User::query()->where('email', $email)->exists()) {
                throw new DomainException('An account already uses that email address.');
            }
            if ($username !== null && User::query()->where('username', $username)->exists()) {
                throw new DomainException('That username is already in use. Choose another.');
            }

            throw new DomainException('Could not create a new Member. Review the audit before retrying.');
        }
    }

    private function create(string $name, string $email, #[SensitiveParameter] string $password, bool $firstAdmin, ?string $username): User
    {
        $user = new User(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
        $user->username = $username;
        $user->is_admin = $firstAdmin;
        if (! $user->save()) {
            throw new DomainException($firstAdmin ? 'First-admin creation was cancelled.' : 'Member creation was cancelled.');
        }

        return $user;
    }

    private function audit(User $user, ?User $actor): void
    {
        app(AuditLogWriter::class)->record(DB::connection(), $actor?->id, $user->id,
            'console_user_created', 'Console user created', properties: ['first_admin' => $actor === null]);
    }

    private function requireConsole(): void
    {
        if (! app()->runningInConsole()) {
            throw new DomainException('Account creation requires the deployment console.');
        }
    }
}

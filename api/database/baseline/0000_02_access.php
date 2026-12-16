<?php

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class
{
    public function create(bool $teams): void
    {
        $tableNames = config('permission.table_names');
        $columnNames = config('permission.column_names');
        $pivotRole = $columnNames['role_pivot_key'] ?? 'role_id';
        $pivotPermission = $columnNames['permission_pivot_key'] ?? 'permission_id';

        if ($teams) {
            Schema::create('teams', static function (Blueprint $table) {
                $table->id();
                $table->string('slug')->unique('portal_teams_slug_unique');
                $table->string('name');
                $table->timestamps();
                $table->timestamp('archived_at')->nullable();
            });
            Schema::create('team_memberships', static function (Blueprint $table) {
                $table->foreignId('team_id')->constrained('teams')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->primary(['team_id', 'user_id']);
            });
        }

        Schema::create($tableNames['permissions'], static function (Blueprint $table) {
            $table->id(); // permission id
            $table->string('name');
            $table->string('guard_name');
            $table->timestamps();

            $table->unique(['name', 'guard_name']);
        });

        Schema::create($tableNames['roles'], static function (Blueprint $table) use ($teams, $columnNames) {
            $table->id(); // role id
            if ($teams || config('permission.testing')) { // permission.testing is a fix for sqlite testing
                $table->unsignedBigInteger($columnNames['team_foreign_key'])->nullable();
                $table->index($columnNames['team_foreign_key'], 'roles_team_foreign_key_index');
            }
            $table->string('name');
            $table->string('guard_name');
            $table->timestamps();
            if ($teams || config('permission.testing')) {
                $table->unique([$columnNames['team_foreign_key'], 'name', 'guard_name']);
            } else {
                $table->unique(['name', 'guard_name']);
            }
        });

        Schema::create($tableNames['model_has_permissions'], static function (Blueprint $table) use ($tableNames, $columnNames, $pivotPermission, $teams) {
            $table->unsignedBigInteger($pivotPermission);

            $table->string('model_type');
            $table->unsignedBigInteger($columnNames['model_morph_key']);
            $table->index([$columnNames['model_morph_key'], 'model_type'], 'model_has_permissions_model_id_model_type_index');

            $table->foreign($pivotPermission)
                ->references('id') // permission id
                ->on($tableNames['permissions'])
                ->cascadeOnDelete();
            if ($teams) {
                $table->unsignedBigInteger($columnNames['team_foreign_key']);
                $table->index($columnNames['team_foreign_key'], 'model_has_permissions_team_foreign_key_index');

                $table->primary([$columnNames['team_foreign_key'], $pivotPermission, $columnNames['model_morph_key'], 'model_type'],
                    'model_has_permissions_permission_model_type_primary');
            } else {
                $table->primary([$pivotPermission, $columnNames['model_morph_key'], 'model_type'],
                    'model_has_permissions_permission_model_type_primary');
            }
        });

        Schema::create($tableNames['model_has_roles'], static function (Blueprint $table) use ($tableNames, $columnNames, $pivotRole, $teams) {
            $table->unsignedBigInteger($pivotRole);

            $table->string('model_type');
            $table->unsignedBigInteger($columnNames['model_morph_key']);
            $table->index([$columnNames['model_morph_key'], 'model_type'], 'model_has_roles_model_id_model_type_index');

            $table->foreign($pivotRole)
                ->references('id') // role id
                ->on($tableNames['roles'])
                ->cascadeOnDelete();
            if ($teams) {
                $table->unsignedBigInteger($columnNames['team_foreign_key']);
                $table->index($columnNames['team_foreign_key'], 'model_has_roles_team_foreign_key_index');

                $table->primary([$columnNames['team_foreign_key'], $pivotRole, $columnNames['model_morph_key'], 'model_type'],
                    'model_has_roles_role_model_type_primary');
            } else {
                $table->primary([$pivotRole, $columnNames['model_morph_key'], 'model_type'],
                    'model_has_roles_role_model_type_primary');
            }
        });

        Schema::create($tableNames['role_has_permissions'], static function (Blueprint $table) use ($tableNames, $pivotRole, $pivotPermission) {
            $table->unsignedBigInteger($pivotPermission);
            $table->unsignedBigInteger($pivotRole);

            $table->foreign($pivotPermission)
                ->references('id') // permission id
                ->on($tableNames['permissions'])
                ->cascadeOnDelete();

            $table->foreign($pivotRole)
                ->references('id') // role id
                ->on($tableNames['roles'])
                ->cascadeOnDelete();

            $table->primary([$pivotPermission, $pivotRole], 'role_has_permissions_permission_id_role_id_primary');
        });

        Schema::create('platform_role_assignments', function (Blueprint $table) use ($tableNames): void {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->foreignId('role_id')->constrained($tableNames['roles'])->restrictOnDelete();
        });

        Schema::create('user_access_requests', function (Blueprint $table) use ($teams): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Pending requests store their account ID here. Resolved requests release the slot.
            $table->unsignedBigInteger('pending_user_id')->nullable();
            $table->string('reason', 500);
            $table->timestamp('requested_at');
            $table->timestamp('resolved_at')->nullable();
            $table->index(['user_id', 'id'], 'portal_access_requests_user_id_id_index');
            $table->index(['resolved_at', 'id'], 'portal_access_requests_resolved_at_id_index');
            $table->unsignedBigInteger('team_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
            }
            // Zero is the instance scope. NULL in a unique tuple would not prevent instance duplicates.
            $table->unsignedBigInteger('scope_key')->default(0);
            $table->unique(['scope_key', 'pending_user_id'], 'access_requests_scope_pending_unique');
            $table->index(['team_id', 'resolved_at', 'id'], 'access_requests_scope_status_index');
        });

        if ($teams) {
            Schema::create('team_invitations', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('team_id')->constrained()->restrictOnDelete();
                $table->foreignId('issuer_id')->nullable()->constrained('users')->nullOnDelete();
                $table->char('recipient_digest', 64);
                $table->char('token_digest', 64)->unique();
                $table->char('origin_digest', 64);
                $table->timestamp('expires_at')->index();
                $table->timestamp('accepted_at')->nullable();
                $table->unique(['team_id', 'recipient_digest']);
                $table->boolean('issued_by_instance')->default(false);
                $table->timestamp('declined_at')->nullable();
            });
        }
    }
};

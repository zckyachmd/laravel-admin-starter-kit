<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('team_invitations')) {
            return;
        }

        Schema::table('team_invitations', function (Blueprint $table): void {
            $table->uuid('admin_id')->nullable()->unique();
            $table->timestamp('created_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->foreignUuid('revoked_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('revocation_reason', 500)->nullable();
            // Keep revoked and expired rows in review history, while invitation issuance still locks the team.
            $table->dropUnique(['team_id', 'recipient_digest']);
            $table->index(['team_id', 'recipient_digest'], 'team_invitations_recipient_lookup');
        });

        DB::table('team_invitations')->whereNull('admin_id')->select('id')->chunkById(200, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('team_invitations')->where('id', $row->id)->update(['admin_id' => (string) Str::uuid7()]);
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('team_invitations')) {
            return;
        }

        if (DB::table('team_invitations')->select(['team_id', 'recipient_digest'])
            ->groupBy(['team_id', 'recipient_digest'])->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Cannot restore the old unique invitation constraint while invitation history exists.');
        }

        Schema::table('team_invitations', function (Blueprint $table): void {
            $table->dropForeign(['revoked_by_user_id']);
            $table->dropIndex('team_invitations_recipient_lookup');
            $table->dropUnique(['admin_id']);
            $table->dropColumn(['admin_id', 'created_at', 'revoked_at', 'revoked_by_user_id', 'revocation_reason']);
            $table->unique(['team_id', 'recipient_digest']);
        });
    }
};

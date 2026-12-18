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
        foreach (['users', 'teams'] as $name) {
            if (! Schema::hasTable($name)) {
                continue;
            }
            Schema::table($name, static function (Blueprint $table): void {
                $table->uuid('public_id')->nullable()->unique();
            });
            DB::table($name)->select('id')->whereNull('public_id')->chunkById(500, static function ($rows) use ($name): void {
                foreach ($rows as $row) {
                    DB::table($name)->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid7()]);
                }
            });
            Schema::table($name, static function (Blueprint $table): void {
                $table->uuid('public_id')->nullable(false)->change();
            });
        }
    }

    public function down(): void
    {
        foreach (['users', 'teams'] as $name) {
            if (! Schema::hasTable($name)) {
                continue;
            }
            Schema::table($name, static function (Blueprint $table): void {
                $table->dropUnique(['public_id']);
                $table->dropColumn('public_id');
            });
        }
    }
};

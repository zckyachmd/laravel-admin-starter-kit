<?php

namespace App\Http\Controllers\Api\V1\Users;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

final class ListPortalUserImportHistory
{
    public function __invoke(): JsonResponse
    {
        $batches = DB::table('user_import_audits')->orderByDesc('id')->limit(25)
            ->get(['id', 'actor_id', 'created_at', 'created', 'skipped', 'rejected']);

        return response()->json(['data' => $batches]);
    }
}

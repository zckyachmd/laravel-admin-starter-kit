<?php

namespace App\Http\Controllers\Admin\Users;

use App\Actions\Admin\Users\ApplyUserImport;
use App\Http\Requests\Admin\Users\AdminUserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class ApplyAdminUserImport
{
    public function __invoke(AdminUserImportRequest $request, UserCsvPreview $parser, ApplyUserImport $apply): JsonResponse
    {
        return response()->json($apply->handle((int) $request->user()->getAuthIdentifier(), $request->parsedRows($parser)));
    }
}

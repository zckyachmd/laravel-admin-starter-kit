<?php

namespace App\Http\Controllers\Admin\Users;

use App\Http\Requests\Admin\Users\AdminUserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class PreviewAdminUserImport
{
    public function __invoke(AdminUserImportRequest $request, UserCsvPreview $preview): JsonResponse
    {
        return response()->json(['data' => $request->parsedRows($preview)]);
    }
}

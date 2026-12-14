<?php

namespace App\Http\Controllers\Portal\Users;

use App\Http\Requests\Portal\Users\PortalUserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class PreviewPortalUserImport
{
    public function __invoke(PortalUserImportRequest $request, UserCsvPreview $preview): JsonResponse
    {
        return response()->json(['data' => $request->parsedRows($preview)]);
    }
}

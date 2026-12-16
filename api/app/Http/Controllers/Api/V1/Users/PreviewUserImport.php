<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Http\Requests\V1\Users\UserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class PreviewUserImport
{
    public function __invoke(UserImportRequest $request, UserCsvPreview $preview): JsonResponse
    {
        return response()->json(['data' => $request->parsedRows($preview)]);
    }
}

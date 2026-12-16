<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\ApplyUserImport as ApplyUserImportAction;
use App\Http\Requests\V1\Users\UserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class ApplyUserImport
{
    public function __invoke(UserImportRequest $request, UserCsvPreview $parser, ApplyUserImportAction $apply): JsonResponse
    {
        return response()->json($apply->handle((int) $request->user()->getAuthIdentifier(), $request->parsedRows($parser)));
    }
}

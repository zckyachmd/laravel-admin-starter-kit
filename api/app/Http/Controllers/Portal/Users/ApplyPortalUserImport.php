<?php

namespace App\Http\Controllers\Portal\Users;

use App\Actions\Portal\Users\ApplyUserImport;
use App\Http\Requests\Portal\Users\PortalUserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;

final class ApplyPortalUserImport
{
    public function __invoke(PortalUserImportRequest $request, UserCsvPreview $parser, ApplyUserImport $apply): JsonResponse
    {
        return response()->json($apply->handle((int) $request->user()->getAuthIdentifier(), $request->parsedRows($parser)));
    }
}

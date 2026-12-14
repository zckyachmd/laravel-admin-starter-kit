<?php

namespace App\Http\Controllers\Admin\Users;

use App\Http\Requests\Admin\Users\PreviewAdminUserImportRequest;
use App\Support\Imports\UserCsvPreview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

final class PreviewAdminUserImport
{
    public function __invoke(PreviewAdminUserImportRequest $request, UserCsvPreview $preview): JsonResponse
    {
        /** @var UploadedFile $file */
        $file = $request->validated('file');
        // Validate the actual CSV, not a client-supplied filename or MIME type.
        $contents = file_get_contents($file->getPathname(), false, null, 0, UserCsvPreview::MAX_BYTES + 1);
        if ($contents === false) {
            throw ValidationException::withMessages(['file' => __('users.preview_unreadable')]);
        }

        $result = $preview->parse($contents);
        if ($result['file_error'] !== null) {
            throw ValidationException::withMessages(['file' => __('users.preview_'.$result['file_error'])]);
        }

        return response()->json(['data' => $result['rows']]);
    }
}

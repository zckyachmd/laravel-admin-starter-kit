<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Actions\Portal\Settings\ManagePortalSettings;
use App\Http\Requests\V1\Portal\WritePortalSettingsRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PortalSettingsController
{
    public function show(Request $request, ManagePortalSettings $settings): JsonResponse
    {
        return response()->json(['data' => $settings->read($request->user(), $request)]);
    }

    public function update(WritePortalSettingsRequest $request, ManagePortalSettings $settings): JsonResponse
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403);
        $settings->write(
            $request->user()->id,
            $request,
            $request->validated('settings'),
            $request->validated('password'),
            $request->validated('totp_code'),
        );

        return $this->show($request, $settings);
    }
}

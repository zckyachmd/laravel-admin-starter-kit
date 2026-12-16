<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Actions\Settings\ManagePortalSettings;
use App\Http\Requests\V1\Portal\WritePortalSettingsRequest;
use App\Platform\Settings\PortalSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Lang;

final class PortalSettingsController
{
    public function show(Request $request, ManagePortalSettings $settings): JsonResponse
    {
        $data = $settings->read($request->user(), $request);
        foreach (PortalSettings::catalog() as $group => $definitions) {
            foreach (array_keys($definitions) as $key) {
                $translation = "portal-settings.{$group}.{$key}";
                $label = static fn (string $locale): array => [
                    'name' => Lang::string($translation.'.name', [], $locale, fallback: false),
                    'description' => Lang::string($translation.'.description', [], $locale, fallback: false),
                ];
                $data['settings'][$key]['labels'] = ['en' => $label('en'), 'id' => $label('id')];
            }
        }

        return response()->json(['data' => $data]);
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

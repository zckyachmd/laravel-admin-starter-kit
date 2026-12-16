<?php

namespace App\Http\Controllers\Api\V1\Settings;

use App\Actions\Settings\ManageInstanceSettings;
use App\Http\Requests\V1\Settings\WriteInstanceSettingsRequest;
use App\Listeners\TraceApiRequest;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Lang;

final class InstanceSettingsController
{
    public function show(Request $request, ManageInstanceSettings $settings): JsonResponse
    {
        $data = $settings->read($request->user());
        foreach (InstanceSettings::catalog() as $group => $definitions) {
            foreach (array_keys($definitions) as $key) {
                $translation = "instance-settings.{$group}.{$key}";
                $label = static fn (string $locale): array => [
                    'name' => Lang::string($translation.'.name', [], $locale, fallback: false),
                    'description' => Lang::string($translation.'.description', [], $locale, fallback: false),
                ];
                $data['settings'][$key]['labels'] = ['en' => $label('en'), 'id' => $label('id')];
            }
        }

        return response()->json(['data' => $data]);
    }

    public function update(WriteInstanceSettingsRequest $request, ManageInstanceSettings $settings): JsonResponse
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403);
        $settings->write(
            $request->user()->id,
            TraceApiRequest::requestId($request),
            $request->validated('settings'),
            $request->validated('password'),
            $request->validated('totp_code'),
        );

        return $this->show($request, $settings);
    }
}

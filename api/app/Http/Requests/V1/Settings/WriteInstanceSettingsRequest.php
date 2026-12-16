<?php

namespace App\Http\Requests\V1\Settings;

use App\Platform\Settings\InstanceSettings;
use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;

final class WriteInstanceSettingsRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return array_replace($body, ['body' => $body]);
    }

    public function rules(): array
    {
        return [
            'body' => ['array:settings,password,totp_code'],
            'settings' => ['required', 'array:'.implode(',', array_keys(InstanceSettings::defaults())), 'min:1'],
            'settings.*' => ['required', 'boolean:strict'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}

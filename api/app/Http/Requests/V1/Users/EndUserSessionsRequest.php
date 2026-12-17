<?php

namespace App\Http\Requests\V1\Users;

use App\Actions\Users\EndUserSessions;
use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;

final class EndUserSessionsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->isJson() && ! $this->session()->has('login.id')
            && $this->header('Origin') === $this->getSchemeAndHttpHost()
            && $this->getSchemeAndHttpHost() === config('app.url')
            && (($this->isSecure() && config('session.secure') === true)
                || (app()->environment('local', 'testing')
                    && in_array($this->getHost(), ['localhost', '127.0.0.1'], true)
                    && in_array($this->ip(), ['127.0.0.1', '::1'], true)));
    }

    public function validationData(): array
    {
        $body = $this->json()->all();
        if (is_string($body['reason'] ?? null)) {
            $body['reason'] = trim($body['reason'], " \t\r\n");
        }

        return ['payload' => $body] + $body;
    }

    public function rules(): array
    {
        return [
            'payload' => ['required', 'array:password,totp_code,reason'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'string', 'regex:/\A[0-9]{6}\z/D'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:'.EndUserSessions::REASON_LIMIT, 'regex:'.EndUserSessions::REASON_PATTERN],
        ];
    }
}

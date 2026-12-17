<?php

namespace App\Http\Requests\V1;

use Illuminate\Foundation\Http\FormRequest;

abstract class FactorRecoveryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return config('app.debug') === false && $this->isJson() && ! $this->session()->has('login.id')
            && $this->header('Origin') === $this->getSchemeAndHttpHost()
            && $this->getSchemeAndHttpHost() === config('app.url')
            && (($this->isSecure() && config('session.secure') === true) || (app()->environment('local', 'testing')
                && in_array($this->getHost(), ['localhost', '127.0.0.1'], true)
                && in_array($this->ip(), ['127.0.0.1', '::1'], true)));
    }

    public function validationData(): array
    {
        $payload = $this->json()->all();

        return ['payload' => $payload] + $payload;
    }
}

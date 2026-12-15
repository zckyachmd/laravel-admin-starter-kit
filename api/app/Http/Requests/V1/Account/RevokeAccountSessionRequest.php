<?php

namespace App\Http\Requests\V1\Account;

use Illuminate\Foundation\Http\FormRequest;

class RevokeAccountSessionRequest extends FormRequest
{
    public function validationData(): array
    {
        $contentType = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        return ['selector' => $contentType === 'application/json' ? json_decode($this->getContent(), true) : null];
    }

    public function rules(): array
    {
        return [
            'selector' => ['required', 'array:session_token'],
            'selector.session_token' => ['required', 'string', 'max:1024'],
        ];
    }
}

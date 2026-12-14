<?php

namespace App\Http\Requests\Portal\Users;

use Illuminate\Foundation\Http\FormRequest;

class UpdatePortalUserStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        $origin = $this->header('Origin');

        return $origin === null || $origin === $this->getSchemeAndHttpHost();
    }

    public function validationData(): array
    {
        $contentType = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        return ['status' => $contentType === 'application/json' ? json_decode($this->getContent(), true) : null];
    }

    public function rules(): array
    {
        return [
            'status' => ['required', 'array:is_disabled'],
            'status.is_disabled' => ['required', 'boolean:strict'],
        ];
    }
}

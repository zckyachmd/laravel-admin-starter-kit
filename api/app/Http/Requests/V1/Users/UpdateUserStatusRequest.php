<?php

namespace App\Http\Requests\V1\Users;

use App\Enums\UserStatusReason;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateUserStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        $origin = $this->header('Origin');

        return $origin === null || $origin === $this->getSchemeAndHttpHost();
    }

    public function validationData(): array
    {
        $contentType = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        $payload = $contentType === 'application/json' ? json_decode($this->getContent(), true) : null;
        if (is_array($payload) && is_string($payload['reason_detail'] ?? null)) {
            $payload['reason_detail'] = trim($payload['reason_detail']);
        }

        return ['status' => $payload];
    }

    public function rules(): array
    {
        return [
            'status' => ['required', 'array:is_disabled,reason,reason_detail,status_revision'],
            'status.is_disabled' => ['required', 'boolean:strict'],
            'status.status_revision' => ['required', 'integer:strict', 'min:0', 'max:9007199254740991'],
            'status.reason' => ['required', Rule::enum(UserStatusReason::class)],
            'status.reason_detail' => ['required', 'string', 'max:'.UserStatusReason::DETAIL_LIMIT],
        ];
    }
}

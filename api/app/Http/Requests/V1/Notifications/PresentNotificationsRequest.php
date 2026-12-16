<?php

namespace App\Http\Requests\V1\Notifications;

use Illuminate\Foundation\Http\FormRequest;

final class PresentNotificationsRequest extends FormRequest
{
    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'notification_ids' => ['required', 'array', 'list', 'min:1', 'max:25'],
            'notification_ids.*' => ['required', 'uuid', 'distinct'],
            'installation_id' => ['required', 'uuid'],
            'receipt' => ['sometimes', 'string', 'regex:/\A[0-9a-f]{64}\z/'],
            'endpoint_hash' => ['nullable', 'string', 'regex:/\A[0-9a-f]{64}\z/'],
        ];
    }
}

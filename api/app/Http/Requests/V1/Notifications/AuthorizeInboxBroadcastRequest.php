<?php

namespace App\Http\Requests\V1\Notifications;

use Illuminate\Foundation\Http\FormRequest;

final class AuthorizeInboxBroadcastRequest extends FormRequest
{
    public function rules(): array
    {
        $channel = $this->route('team') === null
            ? 'regex:/\Aprivate-portal\.inbox\.[1-9][0-9]{0,19}\z/'
            : 'regex:/\Aprivate-portal\.inbox\.[1-9][0-9]{0,19}\.team\.[1-9][0-9]{0,19}\z/';

        return [
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string', $channel],
        ];
    }
}

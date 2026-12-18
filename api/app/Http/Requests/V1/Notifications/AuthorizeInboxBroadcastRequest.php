<?php

namespace App\Http\Requests\V1\Notifications;

use App\Support\PublicIds;
use Illuminate\Foundation\Http\FormRequest;

final class AuthorizeInboxBroadcastRequest extends FormRequest
{
    public function rules(): array
    {
        $uuid = PublicIds::PATTERN;
        $suffix = $this->route('team') === null ? '' : '\.team\.'.$uuid;
        $channel = 'regex:/\Aprivate-portal\.inbox\.'.$uuid.$suffix.'\z/';

        return [
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string', $channel],
        ];
    }
}

<?php

namespace App\Http\Requests\V1\WebPush;

use App\Platform\WebPush\WebPushConfiguration;
use App\Platform\WebPush\WebPushEndpoint;
use Closure;
use Illuminate\Foundation\Http\FormRequest;

final class StoreWebPushSubscriptionRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'endpoint' => ['bail', 'required', 'string', 'max:'.WebPushEndpoint::MAX_LENGTH,
                static fn (string $attribute, string $value, Closure $fail) => WebPushEndpoint::allowed($value)
                    ?: $fail('This browser push endpoint is not supported.')],
            'keys' => ['required', 'array:p256dh,auth'],
            'keys.p256dh' => ['bail', 'required', 'string', 'size:87',
                static fn (string $attribute, string $value, Closure $fail) => WebPushConfiguration::validKey($value, 65, point: true)
                    ?: $fail('The browser public key is invalid.')],
            'keys.auth' => ['bail', 'required', 'string', 'size:22',
                static fn (string $attribute, string $value, Closure $fail) => WebPushConfiguration::validKey($value, 16)
                    ?: $fail('The browser authentication key is invalid.')],
            'expirationTime' => ['nullable', 'integer', 'min:'.now()->getTimestampMs(), 'max:4102444800000'],
        ];
    }
}

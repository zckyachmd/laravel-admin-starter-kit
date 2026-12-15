<?php

namespace App\Http\Requests\V1\Push;

use App\Platform\Push\WebPushEndpoint;
use Illuminate\Foundation\Http\FormRequest;

final class DeletePushSubscriptionRequest extends FormRequest
{
    public function rules(): array
    {
        // Deletion is scoped by actor and hash; it cannot contact or validate the endpoint.
        return ['endpoint' => ['required', 'string', 'max:'.WebPushEndpoint::MAX_LENGTH]];
    }
}

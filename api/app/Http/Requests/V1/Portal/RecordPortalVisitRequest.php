<?php

namespace App\Http\Requests\V1\Portal;

use App\Platform\Activity\PortalHistory;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class RecordPortalVisitRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return ['body' => $body];
    }

    public function rules(): array
    {
        return [
            'body' => ['required', 'array:module'],
            'body.module' => ['required', 'string', Rule::in(array_keys(PortalHistory::VISIT_CAPABILITIES))],
        ];
    }
}

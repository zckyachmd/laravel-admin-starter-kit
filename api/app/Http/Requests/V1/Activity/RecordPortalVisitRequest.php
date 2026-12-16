<?php

namespace App\Http\Requests\V1\Activity;

use App\Platform\Activity\VisitModule;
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
            'body.module' => ['required', 'string', Rule::enum(VisitModule::class)],
        ];
    }
}

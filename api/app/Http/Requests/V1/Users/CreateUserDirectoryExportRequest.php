<?php

namespace App\Http\Requests\V1\Users;

use App\Enums\UserDirectoryExportColumn;
use Illuminate\Validation\Rule;
use stdClass;

final class CreateUserDirectoryExportRequest extends ExportUsersRequest
{
    public function validationData(): array
    {
        $data = $this->json()->all();

        // PHP's associative JSON decode turns objects with sequential numeric
        // keys into lists. Retain the JSON value to require an actual array.
        if (array_key_exists('columns', $data)) {
            $body = json_decode($this->getContent());
            if ($body instanceof stdClass) {
                $data['columns'] = is_array($body->columns ?? null) ? $body->columns : null;
            }
        }

        return $data;
    }

    public function rules(): array
    {
        return [
            ...parent::rules(),
            'locale' => ['sometimes', 'required', Rule::in(['en', 'id'])],
            'columns' => ['bail', 'sometimes', 'required', 'array', 'list', 'min:1', 'max:5', 'contains:'.UserDirectoryExportColumn::Name->value],
            'columns.*' => ['bail', 'required', 'string', 'distinct:strict', Rule::enum(UserDirectoryExportColumn::class)],
        ];
    }
}

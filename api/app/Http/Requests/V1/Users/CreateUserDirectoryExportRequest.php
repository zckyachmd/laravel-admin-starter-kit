<?php

namespace App\Http\Requests\V1\Users;

use Illuminate\Validation\Rule;

final class CreateUserDirectoryExportRequest extends ExportUsersRequest
{
    public function validationData(): array
    {
        return $this->json()->all();
    }

    public function rules(): array
    {
        return [...parent::rules(), 'locale' => ['sometimes', 'required', Rule::in(['en', 'id'])]];
    }
}

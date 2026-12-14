<?php

namespace App\Http\Requests\Admin\Users;

use App\Support\Imports\UserCsvPreview;
use Illuminate\Foundation\Http\FormRequest;

final class PreviewAdminUserImportRequest extends FormRequest
{
    public function authorize(): bool
    {
        $origin = $this->header('Origin');

        return $origin === null || $origin === $this->getSchemeAndHttpHost();
    }

    public function validationData(): array
    {
        $type = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        return ['file' => $type === 'multipart/form-data' ? $this->file('file') : null];
    }

    public function rules(): array
    {
        return ['file' => ['bail', 'required', 'file', 'max:'.(UserCsvPreview::MAX_BYTES / 1024)]];
    }

    public function attributes(): array
    {
        return ['file' => __('users.preview_csv_file')];
    }
}

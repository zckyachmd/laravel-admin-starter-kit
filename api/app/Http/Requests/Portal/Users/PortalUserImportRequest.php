<?php

namespace App\Http\Requests\Portal\Users;

use App\Support\Imports\UserCsvPreview;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

final class PortalUserImportRequest extends FormRequest
{
    public function authorize(): bool
    {
        $origin = $this->header('Origin');

        return $origin === null || $origin === $this->getSchemeAndHttpHost();
    }

    public function validationData(): array
    {
        $type = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        return [
            'file' => $type === 'multipart/form-data' ? $this->file('file') : null,
            'confirmation' => $this->post('confirmation'),
        ];
    }

    public function rules(): array
    {
        $rules = ['file' => ['bail', 'required', 'file', 'max:'.(UserCsvPreview::MAX_BYTES / 1024)]];
        if ($this->routeIs('api.v1.portal.users.import.apply')) {
            $rules['confirmation'] = ['required', 'string', 'in:create-only'];
        }

        return $rules;
    }

    public function messages(): array
    {
        return [
            'confirmation.required' => __('users.import_confirmation'),
            'confirmation.string' => __('users.import_confirmation'),
            'confirmation.in' => __('users.import_confirmation'),
        ];
    }

    public function attributes(): array
    {
        return ['file' => __('users.preview_csv_file')];
    }

    /**
     * @return list<array{line: int, data: ?array{name: string, email: string}, errors: list<string>}>
     */
    public function parsedRows(UserCsvPreview $parser): array
    {
        /** @var UploadedFile $file */
        $file = $this->validated('file');
        $contents = file_get_contents($file->getPathname(), false, null, 0, UserCsvPreview::MAX_BYTES + 1);
        if ($contents === false) {
            throw ValidationException::withMessages(['file' => __('users.preview_unreadable')]);
        }

        $result = $parser->parse($contents);
        if ($result['file_error'] !== null) {
            throw ValidationException::withMessages(['file' => __('users.preview_'.$result['file_error'])]);
        }

        return $result['rows'];
    }
}

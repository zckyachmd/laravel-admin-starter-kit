<?php

namespace App\Http\Requests\V1\Teams;

use App\Rules\AccountEmail;
use App\Rules\BcryptPasswordInput;
use App\Support\PublicIds;
use Illuminate\Foundation\Http\FormRequest;

final class WriteTeamAdmissionRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return array_replace($body, ['body' => $body]);
    }

    public function rules(): array
    {
        return [
            'body' => ['array:email,candidate_id,password,totp_code'],
            'email' => ['required_without:candidate_id', 'prohibits:candidate_id', ...array_values(array_filter(
                AccountEmail::rules(limitFirst: true), static fn ($rule) => $rule !== 'required',
            ))],
            'candidate_id' => ['sometimes', 'required', 'string', 'regex:/\A'.PublicIds::PATTERN.'\z/'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}

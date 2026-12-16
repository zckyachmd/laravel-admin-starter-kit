<?php

namespace App\Http\Requests\V1\Teams;

use App\Rules\AccountEmail;
use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;

final class IssueTeamInvitationRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return array_replace($body, ['body' => $body]);
    }

    public function rules(): array
    {
        return [
            'body' => ['array:email,password,totp_code'],
            'email' => AccountEmail::rules(limitFirst: true),
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}

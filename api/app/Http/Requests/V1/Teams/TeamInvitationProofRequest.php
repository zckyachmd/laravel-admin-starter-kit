<?php

namespace App\Http\Requests\V1\Teams;

use Illuminate\Foundation\Http\FormRequest;

final class TeamInvitationProofRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return array_replace($body, ['body' => $body]);
    }

    public function rules(): array
    {
        return ['body' => ['array:token'], 'token' => ['required', 'string', 'regex:/\A[0-9a-f]{64}\z/D']];
    }
}

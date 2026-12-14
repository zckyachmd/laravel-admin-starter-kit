<?php

namespace App\Http\Requests\Portal\Users;

use Illuminate\Foundation\Http\FormRequest;

class IssueMemberInvitationRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->json()->all();

        return array_replace($fields, ['invitation' => $fields]);
    }

    public function rules(): array
    {
        return [
            'invitation' => ['array:channel'],
            'channel' => ['required', 'string', 'in:email,link'],
        ];
    }
}

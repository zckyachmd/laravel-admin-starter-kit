<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

final class PasskeySignInRequest extends FormRequest
{
    public function rules(): array
    {
        return ['credential' => ['required', 'array']];
    }
}

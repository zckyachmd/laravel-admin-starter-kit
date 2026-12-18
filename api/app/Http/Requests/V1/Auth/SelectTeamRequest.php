<?php

namespace App\Http\Requests\V1\Auth;

use App\Support\PublicIds;
use Illuminate\Foundation\Http\FormRequest;

final class SelectTeamRequest extends FormRequest
{
    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['team_id' => ['present', 'nullable', 'string', 'regex:/\A'.PublicIds::PATTERN.'\z/']];
    }
}

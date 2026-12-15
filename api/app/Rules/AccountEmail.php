<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\Validator;

final class AccountEmail implements ValidationRule
{
    public const MAX_LENGTH = 254;

    public function __construct(private readonly bool $limitFirst = false) {}

    /** @return array{string, string, self} */
    public static function rules(): array
    {
        return ['required', 'string', new self];
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        // Presence and type are handled by the caller; Laravel validates format and length.
        if (! is_string($value)) {
            return;
        }

        $max = 'max:'.self::MAX_LENGTH;
        $rules = $this->limitFirst ? ['bail', $max, 'email:rfc'] : ['email:rfc', $max];
        $validator = Validator::make([$attribute => $value], [$attribute => $rules]);

        foreach ($validator->errors()->get($attribute) as $message) {
            $fail($message);
        }
    }
}

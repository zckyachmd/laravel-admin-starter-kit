<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class BcryptPasswordInput implements ValidationRule
{
    /** @return array{string, string, string, self} */
    public static function rules(): array
    {
        return ['bail', 'required', 'string', new self];
    }

    public static function accepts(string $password): bool
    {
        return strlen($password) <= 72 && ! str_contains($password, "\0");
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || ! self::accepts($value)) {
            $fail('validation.regex')->translate();
        }
    }
}

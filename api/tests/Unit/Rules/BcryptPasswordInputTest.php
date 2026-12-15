<?php

namespace Tests\Unit\Rules;

use App\Rules\BcryptPasswordInput;
use App\Rules\NewAccountPassword;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

final class BcryptPasswordInputTest extends TestCase
{
    public function test_existing_password_inputs_do_not_inherit_new_account_length_policy(): void
    {
        $input = ['password' => 'Short legacy'];
        $this->assertTrue(Validator::make($input, ['password' => BcryptPasswordInput::rules()])->passes());
        $this->assertFalse(Validator::make($input, ['password' => NewAccountPassword::inputRules()])->passes());
    }

    public function test_new_password_confirmation_and_bcrypt_byte_limit_are_shared(): void
    {
        $valid = str_repeat('é', 36);
        $invalid = $valid.'a';
        $this->assertTrue(BcryptPasswordInput::accepts($valid));
        $this->assertFalse(BcryptPasswordInput::accepts($invalid));
        $this->assertFalse(BcryptPasswordInput::accepts("a\0b"));
        $this->assertTrue(Validator::make(
            ['password' => $valid, 'password_confirmation' => $valid],
            ['password' => NewAccountPassword::inputRules(confirmed: true)],
        )->passes());
        $this->assertFalse(Validator::make(
            ['password' => $valid, 'password_confirmation' => $invalid],
            ['password' => NewAccountPassword::inputRules(confirmed: true)],
        )->passes());
    }
}

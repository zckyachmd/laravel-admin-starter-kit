<?php

namespace Tests\Unit\Rules;

use App\Rules\AccountEmail;
use Illuminate\Support\Facades\Validator;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class AccountEmailTest extends TestCase
{
    #[DataProvider('locales')]
    public function test_custom_rule_matches_native_messages_and_limits(string $locale): void
    {
        app()->setLocale($locale);
        $overLimit = str_repeat('b', 48).'@'.str_repeat('a.', 97).'example.test';
        foreach (['fixture@example.test', 'no-at-symbol', $overLimit] as $value) {
            $data = ['email' => $value];
            self::assertSame(
                Validator::make($data, ['email' => ['required', 'string', 'email:rfc', 'max:254']])->errors()->get('email'),
                Validator::make($data, ['email' => AccountEmail::rules()])->errors()->get('email'),
            );
            self::assertSame(
                Validator::make($data, ['email' => ['bail', 'required', 'string', 'max:254', 'email:rfc']])->errors()->get('email'),
                Validator::make($data, ['email' => ['bail', 'required', 'string', new AccountEmail(limitFirst: true)]])->errors()->get('email'),
            );
        }
    }

    /** @return iterable<array{string}> */
    public static function locales(): iterable
    {
        yield ['en'];
        yield ['id'];
    }
}

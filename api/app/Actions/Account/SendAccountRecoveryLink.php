<?php

namespace App\Actions\Account;

use SensitiveParameter;

final class SendAccountRecoveryLink
{
    public function __construct(
        private RecoverAdminCredentials $credentials,
        private SendRecoveryMessage $notify,
    ) {}

    public function handle(#[SensitiveParameter] string $email): void
    {
        $token = $this->credentials->issue($email);
        if ($token === null) {
            return;
        }

        $link = config('app.url').route('portal.recovery.reset', absolute: false).'#'.http_build_query([
            'email' => $email,
            'token' => $token,
        ], encoding_type: PHP_QUERY_RFC3986);

        ($this->notify)($email, $link);
    }
}

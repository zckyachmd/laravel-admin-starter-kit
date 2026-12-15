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
        $issued = $this->credentials->issue($email);
        if ($issued === null) {
            return;
        }

        $link = config('app.url').route('portal.recovery.reset', absolute: false).'#'.http_build_query([
            'email' => $issued['email'],
            'token' => $issued['token'],
        ], encoding_type: PHP_QUERY_RFC3986);

        ($this->notify)($issued['email'], $link);
    }
}

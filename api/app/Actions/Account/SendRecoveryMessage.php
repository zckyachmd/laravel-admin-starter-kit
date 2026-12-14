<?php

namespace App\Actions\Account;

use SensitiveParameter;

interface SendRecoveryMessage
{
    public function __invoke(
        #[SensitiveParameter] string $email,
        #[SensitiveParameter] string $link,
    ): void;
}

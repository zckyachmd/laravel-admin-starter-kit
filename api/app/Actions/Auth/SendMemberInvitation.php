<?php

namespace App\Actions\Auth;

use SensitiveParameter;

interface SendMemberInvitation
{
    /** A confirmed delivery channel label. Throw on failure without disclosing the URL. */
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url, bool $team = false): string;
}

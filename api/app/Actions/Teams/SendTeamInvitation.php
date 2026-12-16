<?php

namespace App\Actions\Teams;

use SensitiveParameter;

interface SendTeamInvitation
{
    /** A confirmed delivery channel label. Throw on failure without disclosing the URL. */
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url): string;
}

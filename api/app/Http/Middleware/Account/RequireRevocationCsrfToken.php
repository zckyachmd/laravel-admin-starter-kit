<?php

namespace App\Http\Middleware\Account;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;

class RequireRevocationCsrfToken extends PreventRequestForgery
{
    protected $addHttpCookie = false;

    protected function hasValidOrigin($request): bool
    {
        // Revocation requires the XSRF token even for same-origin requests.
        return false;
    }

    protected function getTokenFromRequest($request): ?string
    {
        $header = $request->header('X-XSRF-TOKEN');

        if (! is_string($header) || $header === '') {
            return null;
        }

        try {
            return CookieValuePrefix::remove($this->encrypter->decrypt($header, static::serialized()));
        } catch (DecryptException) {
            return null;
        }
    }
}

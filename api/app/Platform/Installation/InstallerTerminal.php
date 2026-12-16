<?php

namespace App\Platform\Installation;

use DomainException;

class InstallerTerminal
{
    public function canRevealGeneratedPassword(): bool
    {
        return defined('STDIN') && defined('STDOUT') && stream_isatty(STDIN) && stream_isatty(STDOUT);
    }

    public function readPasswordFromStdin(): string
    {
        if (! defined('STDIN') || stream_isatty(STDIN)) {
            throw new DomainException('Redirect a protected secret stream to --password-stdin; do not type into a terminal.');
        }

        // 72 bcrypt bytes, a possible final CRLF, and one overflow byte.
        $value = stream_get_contents(STDIN, 75);
        if (! is_string($value) || preg_match('/\A([^\r\n\x00]{1,72})(?:\r?\n)?\z/D', $value, $match) !== 1) {
            throw new DomainException('Standard input must contain exactly one password of at most 72 bytes.');
        }

        return $match[1];
    }

    public function generatePassword(): string
    {
        // Safe to print as raw console text; 32 random bytes fit within bcrypt's input limit.
        return 'A!9-'.bin2hex(random_bytes(32));
    }
}

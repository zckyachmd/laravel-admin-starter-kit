<?php

namespace App\Support\Imports;

use App\Rules\AccountEmail;
use Illuminate\Support\Facades\Validator;

final class UserCsvPreview
{
    public const MAX_BYTES = 256 * 1024;

    public const MAX_DATA_LINES = 1000;

    private const MAX_LINE_BYTES = 4096;

    /**
     * Validate a bounded, in-memory CSV without account lookups or writes.
     *
     * @return array{file_error: ?string, rows: list<array{line: int, data: ?array{name: string, email: string}, errors: list<string>}>}
     */
    public function parse(string $csv): array
    {
        if (strlen($csv) > self::MAX_BYTES) {
            return ['file_error' => 'file_too_large', 'rows' => []];
        }

        if (! mb_check_encoding($csv, 'UTF-8')) {
            return ['file_error' => 'invalid_encoding', 'rows' => []];
        }

        if (str_starts_with($csv, "\xEF\xBB\xBF")) {
            $csv = substr($csv, 3);
        }

        $normalized = str_replace("\r\n", "\n", $csv);
        $lines = explode("\n", str_ends_with($normalized, "\n") ? substr($normalized, 0, -1) : $normalized);

        if (array_shift($lines) !== 'name,email') {
            return ['file_error' => 'invalid_header', 'rows' => []];
        }

        if (count($lines) > self::MAX_DATA_LINES) {
            return ['file_error' => 'too_many_rows', 'rows' => []];
        }

        $rows = [];
        $emailRows = [];

        foreach ($lines as $offset => $line) {
            if (trim($line, ' ') === '') {
                continue;
            }

            $entry = ['line' => $offset + 2, 'data' => null, 'errors' => []];

            // Name and email are single-line fields; only doubled quotes escape a quote.
            if (strlen($line) > self::MAX_LINE_BYTES || preg_match('/\A(?:[^",\r\n]*|"(?:[^"\r\n]|"")*"),(?:[^",\r\n]*|"(?:[^"\r\n]|"")*")\z/', $line) !== 1) {
                $entry['errors'][] = 'invalid_row';
                $rows[] = $entry;

                continue;
            }

            [$name, $email] = str_getcsv($line, escape: '');
            $name = trim((string) $name, ' ');
            $email = strtolower(trim((string) $email, ' '));

            if ($name === '' || mb_strlen($name, 'UTF-8') > 255 || preg_match('/\p{Cc}/u', $name) !== 0) {
                $entry['errors'][] = 'invalid_name';
            }

            if (strlen($email) > AccountEmail::MAX_LENGTH || filter_var($email, FILTER_VALIDATE_EMAIL) === false
                || Validator::make(['email' => $email], ['email' => AccountEmail::rules()])->fails()) {
                $entry['errors'][] = 'invalid_email';
            } else {
                $emailRows[$email][] = count($rows);
            }

            if ($entry['errors'] === []) {
                $entry['data'] = ['name' => $name, 'email' => $email];
            }

            $rows[] = $entry;
        }

        foreach ($emailRows as $indexes) {
            if (count($indexes) < 2) {
                continue;
            }

            foreach ($indexes as $index) {
                $rows[$index]['data'] = null;
                $rows[$index]['errors'][] = 'duplicate_email';
            }
        }

        return ['file_error' => null, 'rows' => $rows];
    }
}

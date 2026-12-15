<?php

namespace Tests\Unit\Support;

use App\Support\Imports\UserCsvPreview;
use Tests\TestCase;

final class UserCsvPreviewTest extends TestCase
{
    public function test_preview_uses_the_global_account_email_policy(): void
    {
        $oversizedDomain = str_repeat('a.', 97).'example.test';
        $email = str_repeat('b', 48).'@'.$oversizedDomain;
        self::assertGreaterThan(254, strlen($email));
        $result = (new UserCsvPreview)->parse("name,email\nExample,{$email}\n");

        self::assertSame(['invalid_email'], $result['rows'][0]['errors']);
        self::assertNull($result['rows'][0]['data']);
    }

    public function test_preview_accepts_bom_and_quoted_names_and_retains_line_numbers(): void
    {
        $actual = (new UserCsvPreview)->parse(
            "\xEF\xBB\xBFname,email\r\n\"Ayu, \"\"Rin\"\"\",AYU@example.test\r\n\r\n  Léa  , lea@example.test \r\n",
        );

        self::assertSame([
            'file_error' => null,
            'rows' => [
                ['line' => 2, 'data' => ['name' => 'Ayu, "Rin"', 'email' => 'ayu@example.test'], 'errors' => []],
                ['line' => 4, 'data' => ['name' => 'Léa', 'email' => 'lea@example.test'], 'errors' => []],
            ],
        ], $actual);
    }

    public function test_preview_separates_valid_rows_from_invalid_or_duplicate_rows(): void
    {
        $actual = (new UserCsvPreview)->parse(
            "name,email\nAyu,ayu@example.test\nBima,AYU@example.test\n,not-an-address\nA third,unexpected,cell\nLéa,lea@example.test\n",
        );

        self::assertSame([
            'file_error' => null,
            'rows' => [
                ['line' => 2, 'data' => null, 'errors' => ['duplicate_email']],
                ['line' => 3, 'data' => null, 'errors' => ['duplicate_email']],
                ['line' => 4, 'data' => null, 'errors' => ['invalid_name', 'invalid_email']],
                ['line' => 5, 'data' => null, 'errors' => ['invalid_row']],
                ['line' => 6, 'data' => ['name' => 'Léa', 'email' => 'lea@example.test'], 'errors' => []],
            ],
        ], $actual);
    }

    public function test_preview_rejects_wrong_schema_and_over_limit_files_without_rows(): void
    {
        $preview = new UserCsvPreview;

        self::assertSame(['file_error' => 'invalid_header', 'rows' => []], $preview->parse("Name,Role,Status\n"));
        self::assertSame(['file_error' => 'invalid_encoding', 'rows' => []], $preview->parse("name,email\n\xff,a@example.test"));
        self::assertSame(['file_error' => 'file_too_large', 'rows' => []], $preview->parse(str_repeat(' ', UserCsvPreview::MAX_BYTES + 1)));
        self::assertSame(['file_error' => 'too_many_rows', 'rows' => []], $preview->parse("name,email\n".str_repeat(" \n", UserCsvPreview::MAX_DATA_LINES + 1)));
        self::assertSame(['file_error' => null, 'rows' => []], $preview->parse("name,email\n"));
    }
}

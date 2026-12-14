<?php

namespace App\Support;

final class SpreadsheetCsv
{
    /**
     * @param  resource  $stream
     * @param  list<string>  $cells
     */
    public static function writeRow($stream, array $cells): void
    {
        $safeCells = array_map(static function (string $cell): string {
            // Spreadsheet apps can ignore leading whitespace and control characters.
            return preg_match('/\A(?:[\p{Z}\p{Cc}\p{Cf}]*[=+@-]|[\t\r\n])/u', $cell) === 1
                ? "'".$cell
                : $cell;
        }, $cells);

        fputcsv($stream, $safeCells, escape: '', eol: "\r\n");
    }
}

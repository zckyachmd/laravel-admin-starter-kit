<?php

namespace App\Support;

use RuntimeException;
use Throwable;
use ZipArchive;

final class SpreadsheetXlsx
{
    public const CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    /** @param iterable<list<string>> $rows */
    public static function build(iterable $rows): string
    {
        $path = tempnam(sys_get_temp_dir(), 'portal-xlsx-');
        if ($path === false) {
            throw new RuntimeException('Unable to prepare the workbook.');
        }

        try {
            $zip = new ZipArchive;
            if ($zip->open($path, ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('Unable to open the workbook.');
            }

            $parts = [
                '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
                '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
                'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Users" sheetId="1" r:id="rId1"/></sheets></workbook>',
                'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
                'xl/worksheets/sheet1.xml' => self::worksheet($rows),
            ];

            $written = true;
            foreach ($parts as $name => $xml) {
                $written = $zip->addFromString($name, $xml) && $written;
            }
            if (! $zip->close() || ! $written) {
                throw new RuntimeException('Unable to complete the workbook.');
            }

            return $path;
        } catch (Throwable $error) {
            unlink($path);

            throw $error;
        }
    }

    /** @param iterable<list<string>> $rows */
    private static function worksheet(iterable $rows): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
        $index = 0;
        foreach ($rows as $row) {
            $index++;
            $xml .= '<row r="'.$index.'">';
            foreach ($row as $column => $value) {
                $safe = htmlspecialchars($value, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE | ENT_DISALLOWED, 'UTF-8');
                // Every cell is a string, even if the name begins with an equals or plus sign.
                $xml .= '<c r="'.chr(65 + $column).$index.'" t="inlineStr"><is><t xml:space="preserve">'.$safe.'</t></is></c>';
            }
            $xml .= '</row>';
        }

        return $xml.'</sheetData></worksheet>';
    }
}

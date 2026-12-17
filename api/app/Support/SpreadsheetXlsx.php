<?php

namespace App\Support;

use RuntimeException;
use Throwable;
use ZipArchive;

final class SpreadsheetXlsx
{
    public const CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    /** @param iterable<list<string>> $rows */
    public static function build(iterable $rows, string $sheetName = 'Users', bool $themed = false): string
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

            $stylesPart = $themed ? '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' : '';
            $stylesRelationship = $themed ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' : '';
            $sheetName = htmlspecialchars($sheetName, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            $parts = [
                '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'.$stylesPart.'</Types>',
                '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
                'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'.$sheetName.'" sheetId="1" r:id="rId1"/></sheets></workbook>',
                'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'.$stylesRelationship.'</Relationships>',
                'xl/worksheets/sheet1.xml' => self::worksheet($rows, $themed),
            ];

            if ($themed) {
                $parts['xl/styles.xml'] = self::styles();
            }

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
    private static function worksheet(iterable $rows, bool $themed): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
        if ($themed) {
            $xml .= '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="2" width="24" customWidth="1"/><col min="3" max="3" width="20" customWidth="1"/></cols>';
        }
        $xml .= '<sheetData>';
        $index = 0;
        foreach ($rows as $row) {
            $index++;
            $style = $themed ? ' s="'.($index === 1 ? 1 : ($index % 2 === 0 ? 2 : 3)).'"' : '';
            $xml .= '<row r="'.$index.'">';
            foreach ($row as $column => $value) {
                $safe = htmlspecialchars($value, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE | ENT_DISALLOWED, 'UTF-8');
                // Every cell is a string, even if the name begins with an equals or plus sign.
                $xml .= '<c r="'.chr(65 + $column).$index.'"'.$style.' t="inlineStr"><is><t xml:space="preserve">'.$safe.'</t></is></c>';
            }
            $xml .= '</row>';
        }

        $xml .= '</sheetData>';
        if ($themed) {
            $xml .= '<autoFilter ref="A1:C'.$index.'"/>';
        }

        return $xml.'</worksheet>';
    }

    private static function styles(): string
    {
        return '<?xml version="1.0" encoding="UTF-8"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<fonts count="2"><font><color rgb="FF18181B"/></font><font><b/><color rgb="FFFFFFFF"/></font></fonts>'
            .'<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FF202024"/><bgColor indexed="64"/></patternFill></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FFFFFEFA"/><bgColor indexed="64"/></patternFill></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FFF8F7F3"/><bgColor indexed="64"/></patternFill></fill></fills>'
            .'<borders count="2"><border/><border><left style="thin"><color rgb="FFE9E6DF"/></left><right style="thin"><color rgb="FFE9E6DF"/></right><top style="thin"><color rgb="FFE9E6DF"/></top><bottom style="thin"><color rgb="FFE9E6DF"/></bottom></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            .self::cellStyle(1, 2).self::cellStyle(0, 3).self::cellStyle(0, 4).'</cellXfs>'
            .'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }

    private static function cellStyle(int $font, int $fill): string
    {
        return '<xf numFmtId="0" fontId="'.$font.'" fillId="'.$fill.'" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>';
    }
}

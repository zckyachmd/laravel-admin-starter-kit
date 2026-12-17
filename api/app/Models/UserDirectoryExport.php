<?php

namespace App\Models;

use App\Support\SpreadsheetXlsx;
use Illuminate\Database\Eloquent\Model;

final class UserDirectoryExport extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['filters' => 'encrypted:array', 'expires_at' => 'immutable_datetime', 'row_count' => 'integer'];
    }

    public function objectKey(): string
    {
        return 'exports/users/'.$this->getKey().'.'.$this->format;
    }

    public function filename(): string
    {
        return 'users-'.$this->created_at->copy()->utc()->format('Ymd\THis\Z').'.'.$this->format;
    }

    public function contentType(): string
    {
        return $this->format === 'xlsx' ? SpreadsheetXlsx::CONTENT_TYPE : 'text/csv; charset=UTF-8';
    }

    /** @return array<string, mixed> */
    public function resource(): array
    {
        return [
            'id' => $this->getKey(),
            'format' => $this->format,
            'status' => $this->status,
            'row_count' => $this->row_count,
            'failure' => $this->failure,
            'expires_at' => $this->expires_at->toISOString(),
        ];
    }
}

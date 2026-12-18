<?php

namespace App\Enums;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

enum UserDirectorySort: string
{
    case NameAsc = 'name_asc';
    case NameDesc = 'name_desc';
    case StatusAsc = 'status_asc';
    case StatusDesc = 'status_desc';
    case LastLoginAsc = 'last_login_at_asc';
    case LastLoginDesc = 'last_login_at_desc';
    case CreatedAtAsc = 'created_at_asc';
    case CreatedAtDesc = 'created_at_desc';

    /** @param Builder<User> $query */
    public function apply(Builder $query): void
    {
        $direction = str_ends_with($this->value, '_desc') ? 'desc' : 'asc';
        $query->reorder();
        if ($this === self::NameAsc || $this === self::NameDesc) {
            $query->orderBy('name', $direction);
        } elseif ($this === self::StatusAsc || $this === self::StatusDesc) {
            $query->selectRaw('(CASE WHEN requires_setup THEN 2 WHEN is_disabled THEN 1 ELSE 0 END) as directory_sort_value')
                ->orderBy('directory_sort_value', $direction);
        } else {
            $column = $this === self::LastLoginAsc || $this === self::LastLoginDesc ? 'last_login_at' : 'created_at';

            // Cursor predicates may reuse the selected expressions. All values are non-null,
            // and the first key keeps unknown timestamps at the end in either direction.
            $query->selectRaw("(CASE WHEN {$column} IS NULL THEN 1 ELSE 0 END) as directory_sort_null")
                ->selectRaw("COALESCE({$column}, '1970-01-01 00:00:00') as directory_sort_value")
                ->orderBy('directory_sort_null')->orderBy('directory_sort_value', $direction);
        }
        $query->orderBy('id');
    }

    /** @return list<string> */
    public function cursorColumns(): array
    {
        return match ($this) {
            self::NameAsc, self::NameDesc => ['name', 'id'],
            self::StatusAsc, self::StatusDesc => ['directory_sort_value', 'id'],
            default => ['directory_sort_null', 'directory_sort_value', 'id'],
        };
    }
}

<?php

namespace App\Actions\Users;

use App\Enums\UserDirectorySort;
use App\Support\PublicIds;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Pagination\Cursor;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;
use JsonException;

final readonly class UserDirectoryCursor
{
    /** @param list<string> $visibleTeams */
    public function __construct(private string $actorId, private array $filters, private array $visibleTeams) {}

    private function context(): string
    {
        return hash('sha256', json_encode(['users-directory:v2', $this->actorId, $this->visibleTeams,
            $this->filters['q'] ?? '', $this->filters['role'] ?? null, $this->filters['status'] ?? null, $this->filters['sort'] ?? 'name_asc',
            isset($this->filters['team_id']) ? $this->filters['team_id'] : null, (int) ($this->filters['per_page'] ?? 25)], JSON_THROW_ON_ERROR));
    }

    public function encode(?Cursor $cursor, int $page): ?string
    {
        if ($cursor === null || $page < 1) {
            return null;
        }

        $columns = $this->sort()->cursorColumns();
        if ($columns === ['name', 'id']) {
            return Crypt::encryptString(json_encode([
                $this->context(), $cursor->parameter('name'), $cursor->parameter('id'), $cursor->pointsToNextItems(), $page,
            ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        }

        return Crypt::encryptString(json_encode([
            $this->context(), $cursor->parameters($columns), $cursor->pointsToNextItems(), $page,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    private function sort(): UserDirectorySort
    {
        return UserDirectorySort::from($this->filters['sort'] ?? UserDirectorySort::NameAsc->value);
    }

    /** @return array{Cursor, int} */
    public function decode(string $token): array
    {
        try {
            $data = json_decode(Crypt::decryptString($token), true, 5, JSON_THROW_ON_ERROR);
            if (is_array($data) && ($data[0] ?? null) === $this->context()) {
                $columns = $this->sort()->cursorColumns();
                if ($columns === ['name', 'id']
                    && is_string($data[1] ?? null) && is_string($data[2] ?? null) && PublicIds::valid($data[2])
                    && is_bool($data[3] ?? null) && is_int($data[4] ?? null) && $data[4] > 0) {
                    return [new Cursor(['name' => $data[1], 'id' => $data[2]], $data[3]), $data[4]];
                }

                $values = $data[1] ?? null;
                if ($columns !== ['name', 'id'] && is_array($values) && count($values) === count($columns)
                    && is_int($data[3] ?? null) && $data[3] > 0 && is_bool($data[2] ?? null)
                    && array_all($values, static fn (mixed $value): bool => is_int($value) || is_string($value))
                    && is_string($id = end($values)) && PublicIds::valid($id)) {
                    return [new Cursor(array_combine($columns, $values), $data[2]), $data[3]];
                }
            }
        } catch (DecryptException|JsonException) {
            // Do not expose whether the token is malformed or belongs to a different context.
        }

        throw ValidationException::withMessages(['cursor' => __('The directory cursor is invalid. Refresh the list and try again.')]);
    }
}

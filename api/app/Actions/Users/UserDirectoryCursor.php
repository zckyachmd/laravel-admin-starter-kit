<?php

namespace App\Actions\Users;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Pagination\Cursor;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;
use JsonException;

final readonly class UserDirectoryCursor
{
    /** @param list<int> $visibleTeams */
    public function __construct(private int $actorId, private array $filters, private array $visibleTeams) {}

    private function context(): string
    {
        return hash('sha256', json_encode(['users-directory:v1', $this->actorId, $this->visibleTeams,
            $this->filters['q'] ?? '', $this->filters['role'] ?? null, $this->filters['status'] ?? null, $this->filters['sort'] ?? 'name_asc',
            isset($this->filters['team_id']) ? (int) $this->filters['team_id'] : null, (int) ($this->filters['per_page'] ?? 25)], JSON_THROW_ON_ERROR));
    }

    public function encode(?Cursor $cursor, int $page): ?string
    {
        if ($cursor === null || $page < 1) {
            return null;
        }

        return Crypt::encryptString(json_encode([
            $this->context(), $cursor->parameter('name'), $cursor->parameter('id'), $cursor->pointsToNextItems(), $page,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    /** @return array{Cursor, int} */
    public function decode(string $token): array
    {
        try {
            $data = json_decode(Crypt::decryptString($token), true, 5, JSON_THROW_ON_ERROR);
            if (is_array($data) && ($data[0] ?? null) === $this->context()
                && is_string($data[1] ?? null) && is_int($data[2] ?? null) && $data[2] > 0
                && is_bool($data[3] ?? null) && is_int($data[4] ?? null) && $data[4] > 0) {
                return [new Cursor(['name' => $data[1], 'id' => $data[2]], $data[3]), $data[4]];
            }
        } catch (DecryptException|JsonException) {
            // Do not expose whether the token is malformed or belongs to a different context.
        }

        throw ValidationException::withMessages(['cursor' => __('The directory cursor is invalid. Refresh the list and try again.')]);
    }
}

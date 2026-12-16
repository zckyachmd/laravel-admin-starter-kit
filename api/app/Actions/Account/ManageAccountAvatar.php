<?php

namespace App\Actions\Account;

use App\Models\User;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use League\Flysystem\FilesystemException;
use Throwable;

final class ManageAccountAvatar
{
    private const string DIRECTORY = 'account-avatars';

    private const int SIZE = 256;

    private const int MAX_BYTES = 768 * 1024;

    private const int MAX_PIXELS = 4_194_304;

    /** @return array<int, string> */
    private const array TYPES = [
        IMAGETYPE_JPEG => 'image/jpeg',
        IMAGETYPE_PNG => 'image/png',
        IMAGETYPE_WEBP => 'image/webp',
    ];

    public function read(User $owner): ?string
    {
        return DB::transaction(function () use ($owner): ?string {
            // Keep the current file readable until any concurrent replacement commits.
            $user = User::query()->sharedLock()->findOrFail($owner->getKey());
            $path = $this->path($user);
            if ($path === null) {
                return null;
            }

            try {
                $disk = $this->disk();

                return $disk->exists($path) ? $disk->get($path) : null;
            } catch (FilesystemException) {
                abort(503);
            }
        });
    }

    public function replace(User $owner, UploadedFile $upload): void
    {
        $normalized = $this->normalize($upload);
        $key = bin2hex(random_bytes(16));
        $path = self::DIRECTORY.'/'.$key.'.png';
        $disk = $this->disk();

        try {
            $written = $disk->put($path, $normalized, 'private');
        } catch (FilesystemException) {
            $this->discard($disk, $path);
            abort(503);
        }
        if (! $written) {
            $this->discard($disk, $path);
            abort(503);
        }

        try {
            $old = $this->changeKey($owner, $key);
        } catch (Throwable $error) {
            $this->discard($disk, $path);
            throw $error;
        }

        $this->discard($disk, $old);
    }

    public function remove(User $owner): void
    {
        $disk = $this->disk();
        $this->discard($disk, $this->changeKey($owner, null));
    }

    private function changeKey(User $owner, ?string $key): ?string
    {
        return DB::transaction(function () use ($owner, $key): ?string {
            $user = User::query()->lockForUpdate()->findOrFail($owner->getKey());
            $old = $this->path($user);
            $user->avatar_key = $key;
            $user->saveOrFail();

            return $old;
        });
    }

    private function path(User $owner): ?string
    {
        $key = $owner->avatar_key;

        return $key !== null && preg_match('/\A[a-f0-9]{32}\z/D', $key) === 1 ? self::DIRECTORY.'/'.$key.'.png' : null;
    }

    private function disk(): Filesystem
    {
        $disk = config('filesystems.default');
        abort_unless(in_array($disk, ['local', 's3'], true), 503);

        return Storage::disk($disk);
    }

    private function discard(Filesystem $disk, ?string $path): void
    {
        if ($path === null) {
            return;
        }

        try {
            if ($disk->delete($path)) {
                return;
            }
        } catch (FilesystemException) {
            // Logical removal is already committed; never restore access to an old avatar.
        }

        Log::warning('account.avatar.cleanup_failed');
    }

    private function normalize(UploadedFile $upload): string
    {
        $size = $upload->getSize();
        if (! $upload->isValid() || $size < 1 || $size > self::MAX_BYTES) {
            $this->invalid();
        }

        $path = $upload->getPathname();
        $image = @getimagesize($path);
        if ($image === false || ! isset(self::TYPES[$image[2]])
            || $upload->getMimeType() !== self::TYPES[$image[2]]
            || $image[0] < 1 || $image[1] < 1 || max($image[0], $image[1]) > 4096
            || $image[0] * $image[1] > self::MAX_PIXELS) {
            $this->invalid();
        }

        abort_unless(extension_loaded('gd'), 503);
        $original = file_get_contents($path, length: self::MAX_BYTES + 1);
        if ($original === false || strlen($original) !== $size) {
            $this->invalid();
        }

        $source = @imagecreatefromstring($original);
        if ($source === false || imagesx($source) !== $image[0] || imagesy($source) !== $image[1]) {
            $this->invalid();
        }

        $avatar = imagecreatetruecolor(self::SIZE, self::SIZE);
        abort_if($avatar === false, 503);
        imagealphablending($avatar, false);
        imagesavealpha($avatar, true);
        $side = min($image[0], $image[1]);
        abort_unless(imagecopyresampled($avatar, $source, 0, 0, intdiv($image[0] - $side, 2), intdiv($image[1] - $side, 2),
            self::SIZE, self::SIZE, $side, $side), 503);

        ob_start();
        try {
            $success = imagepng($avatar);
            $bytes = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        abort_if(! $success || ! is_string($bytes) || ! str_starts_with($bytes, "\x89PNG\r\n\x1a\n"), 503);

        return $bytes;
    }

    private function invalid(): never
    {
        throw ValidationException::withMessages(['avatar' => [__('avatar.invalid')]]);
    }
}

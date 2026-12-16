<?php

namespace Tests\Feature\Api\V1\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class AccountAvatarTest extends TestCase
{
    use RefreshDatabase;

    private const string PATH = '/api/v1/account/avatar';

    private const string DISK = 'account-avatars';

    public function test_avatar_is_private_normalized_and_owned_by_the_session(): void
    {
        $disk = Storage::fake(self::DISK);
        $this->getJson(self::PATH)->assertUnauthorized();
        $this->post(self::PATH, ['avatar' => $this->image()])->assertUnauthorized();
        $this->deleteJson(self::PATH)->assertUnauthorized();

        $denied = User::factory()->create();
        Gate::define(PermissionCatalog::MANAGE_OWN_ACCOUNT, fn (User $user): bool => $user->isNot($denied));
        $this->actingAs($denied, 'web')->getJson(self::PATH)->assertForbidden();

        $owner = User::factory()->create();
        $other = User::factory()->create();
        $this->actingAs($owner, 'web')->getJson(self::PATH)->assertNotFound()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->post(self::PATH, ['avatar' => $this->image(trailer: 'SOURCE-ONLY-TRAILER')])
            ->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');

        $key = $owner->refresh()->avatar_key;
        $this->assertMatchesRegularExpression('/\A[0-9a-f]{32}\z/', $key);
        $this->assertArrayNotHasKey('avatar_key', $owner->toArray());
        $disk->assertExists($key.'.png');
        $this->assertSame('private', $disk->getVisibility($key.'.png'));
        $response = $this->getJson(self::PATH)->assertOk()
            ->assertHeader('Content-Type', 'image/png')->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $bytes = $response->getContent();
        $size = getimagesizefromstring($bytes);
        $this->assertSame([256, 256, IMAGETYPE_PNG], array_slice($size, 0, 3));
        $this->assertStringNotContainsString('SOURCE-ONLY-TRAILER', $bytes);
        $this->get('/storage/'.$key.'.png')->assertForbidden();
        $this->get('/storage/account-avatars/'.$key.'.png')->assertForbidden();
        $this->actingAs($other, 'web')->getJson(self::PATH.'?user_id='.$owner->id)->assertNotFound();
        $this->post(self::PATH, ['avatar' => $this->image()], ['X-Expected-Account' => (string) $owner->id])->assertConflict();
        $this->deleteJson(self::PATH, [], ['X-Expected-Account' => (string) $owner->id])->assertConflict();
        $disk->assertExists($key.'.png');
    }

    #[DataProvider('imageFormats')]
    public function test_valid_formats_are_normalized_and_previous_file_is_removed(string $format): void
    {
        $disk = Storage::fake(self::DISK);
        $this->actingAs($user = $this->createPortalAdmin(), 'web');
        $this->post(self::PATH, ['avatar' => $this->image()])->assertNoContent();
        $old = $user->refresh()->avatar_key;

        $this->post(self::PATH, ['avatar' => $this->image($format)])->assertNoContent();
        $key = $user->refresh()->avatar_key;
        $this->assertNotSame($old, $key);
        $disk->assertMissing($old.'.png');
        $disk->assertExists($key.'.png');

        $this->deleteJson(self::PATH)->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
        $this->deleteJson(self::PATH)->assertNoContent();
        $this->getJson(self::PATH)->assertNotFound();
        $this->assertNull($user->refresh()->avatar_key);
        $disk->assertMissing($key.'.png');
    }

    public static function imageFormats(): iterable
    {
        yield 'JPEG' => ['jpeg'];
        yield 'PNG' => ['png'];
        yield 'WebP' => ['webp'];
    }

    public function test_failed_validation_and_storage_do_not_remove_the_previous_avatar(): void
    {
        $disk = Storage::fake(self::DISK);
        $this->actingAs($user = $this->createPortalAdmin(), 'web');
        $this->post(self::PATH, ['avatar' => $this->image()])->assertNoContent();
        $prior = $user->refresh()->avatar_key;
        $malformed = UploadedFile::fake()->createWithContent('avatar.png', "\x89PNG\r\n\x1a\n");
        $svg = UploadedFile::fake()->createWithContent('avatar.png', '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
        $oversized = $this->image(trailer: str_repeat('x', 768 * 1024));
        $wide = $this->image(width: 4097);
        $manyPixels = $this->image(width: 2049, height: 2048);
        foreach ([$malformed, $svg, $oversized, $wide, $manyPixels] as $invalid) {
            $this->post(self::PATH, ['avatar' => $invalid])->assertUnprocessable()->assertJsonValidationErrors('avatar');
        }

        $failing = Mockery::mock(FilesystemAdapter::class);
        $failing->shouldReceive('put')->once()->andReturn(false);
        $failing->shouldReceive('delete')->once()->andReturn(true);
        Storage::shouldReceive('disk')->with(self::DISK)->andReturn($failing);
        $this->post(self::PATH, ['avatar' => $this->image()])->assertServiceUnavailable();
        $this->assertSame($prior, $user->refresh()->avatar_key);
        $disk->assertExists($prior.'.png');
    }

    public function test_mutations_require_csrf_even_for_same_origin(): void
    {
        Storage::fake(self::DISK);
        $this->actingAs($user = $this->createPortalAdmin(), 'web');
        $xsrf = $this->get('/api/v1/auth/csrf')->assertNoContent()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = ['Sec-Fetch-Site' => 'same-origin'];
        $this->post(self::PATH, ['avatar' => $this->image()], $headers)->assertStatus(419);
        $this->deleteJson(self::PATH, [], $headers)->assertStatus(419);
        $headers['X-XSRF-TOKEN'] = $xsrf;
        $this->post(self::PATH, ['avatar' => $this->image()], $headers)->assertNoContent();
        $this->assertNotNull($user->refresh()->avatar_key);
        $this->deleteJson(self::PATH, [], $headers)->assertNoContent();
    }

    private function image(string $format = 'png', int $width = 320, int $height = 192, string $trailer = ''): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        $this->assertNotFalse($image);
        ob_start();
        try {
            match ($format) {
                'jpeg' => imagejpeg($image),
                'webp' => imagewebp($image),
                default => imagepng($image),
            };
            $bytes = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        $this->assertIsString($bytes);

        return UploadedFile::fake()->createWithContent('ignored-source.'.$format, $bytes.$trailer);
    }
}

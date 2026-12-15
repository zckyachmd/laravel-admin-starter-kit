<?php

namespace App\Http\Controllers\Client;

use App\Http\Controllers\Controller;
use App\Http\Middleware\RequireRecoveryContext;
use App\Platform\Auth\PasskeySignInContext;
use Illuminate\Foundation\Vite;
use Illuminate\Foundation\ViteException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ServeClientApp extends Controller
{
    private const BUILD = 'portal-assets';

    private const ENTRY = 'index.html';

    public function __invoke(Request $request, Vite $vite): Response
    {
        // Vite dev serves web/index.html directly; Laravel only serves built assets.
        abort_if($vite->isRunningHot(), 503);
        $path = public_path(self::BUILD.'/manifest.json');
        abort_unless(is_file($path) && is_readable($path), 503);
        $contents = file_get_contents($path);
        $manifest = is_string($contents) ? json_decode($contents, true) : null;
        $entry = is_array($manifest) ? ($manifest[self::ENTRY] ?? null) : null;
        abort_unless(is_array($entry) && is_string($entry['file'] ?? null) && is_array($entry['css'] ?? []), 503);

        foreach ([$entry['file'], ...($entry['css'] ?? [])] as $file) {
            abort_unless(is_string($file) && preg_match('~^assets/[a-zA-Z0-9._-]+$~D', $file) === 1, 503);
            $asset = public_path(self::BUILD.'/'.$file);
            abort_unless(is_file($asset) && is_readable($asset), 503);
        }

        try {
            $renderer = clone $vite;
            $renderer->createAssetPathsUsing(static fn (string $path): string => '/'.$path);
            $assets = $renderer(self::ENTRY, self::BUILD);
        } catch (ViteException) {
            abort(503);
        }

        $recovery = RequireRecoveryContext::availableFor($request)
            ? (RequireRecoveryContext::preview() ? 'preview' : 'email')
            : 'off';

        return response()->view('portal', [
            'portalPrefix' => config()->string('portal.prefix'),
            'recovery' => $recovery,
            'passkeySignIn' => PasskeySignInContext::available($request) ? 'enabled' : 'disabled',
            'assets' => $assets,
        ], 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}

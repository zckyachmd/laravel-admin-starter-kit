<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ApiDocumentation
{
    private const HEADERS = [
        'Cache-Control' => 'no-store, private',
        'Cross-Origin-Resource-Policy' => 'same-origin',
        'Referrer-Policy' => 'no-referrer',
        'X-Content-Type-Options' => 'nosniff',
        'X-Robots-Tag' => 'noindex, nofollow',
    ];

    public function show(Request $request): Response
    {
        $this->requireLocalOrigin($request);
        $contract = $this->contract();
        abort_unless(is_readable(self::bundle()), 503, 'Install the web development dependencies to open the API reference.', self::HEADERS);

        $nonce = base64_encode(random_bytes(18));

        return response()->view('docs.api-reference', [
            'nonce' => $nonce,
            'contract' => file_get_contents($contract),
        ], 200, self::HEADERS + [
            'Content-Security-Policy' => "default-src 'none'; script-src 'nonce-{$nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ]);
    }

    public function spec(Request $request): BinaryFileResponse
    {
        $this->requireLocalOrigin($request);

        return response()->file($this->contract(), self::HEADERS + ['Content-Type' => 'application/yaml'])->setPrivate();
    }

    public function script(Request $request): BinaryFileResponse
    {
        $this->requireLocalOrigin($request);
        abort_unless(is_readable(self::bundle()), 404, '', self::HEADERS);

        return response()->file(self::bundle(), self::HEADERS + ['Content-Type' => 'text/javascript; charset=utf-8'])->setPrivate();
    }

    private function requireLocalOrigin(Request $request): void
    {
        $origin = $request->headers->get('Origin');
        abort_unless(app()->isLocal() && ($origin === null || $origin === $request->getSchemeAndHttpHost()), 404, '', self::HEADERS);
    }

    private function contract(): string
    {
        $contract = base_path('../contracts/openapi/v1.yaml');
        abort_unless(is_readable($contract), 404, '', self::HEADERS);

        return $contract;
    }

    private static function bundle(): string
    {
        return base_path('../web/node_modules/@scalar/api-reference/dist/browser/standalone.js');
    }
}

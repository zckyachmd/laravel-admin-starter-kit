<?php

// Router for the explicit loopback-only PHP development listener. Not an app route.
const SANDBOX_HOST = '127.0.0.1:19024';
const HEALTH_PATH = '/api/v1/health';

header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

if (PHP_SAPI !== 'cli-server'
    || ($_SERVER['SERVER_ADDR'] ?? '127.0.0.1') !== '127.0.0.1'
    || ($_SERVER['REMOTE_ADDR'] ?? '') !== '127.0.0.1'
    || ($_SERVER['HTTP_HOST'] ?? '') !== SANDBOX_HOST
    || (isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN'] !== 'http://'.SANDBOX_HOST)
    || ! in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'none', ['same-origin', 'none'], true)
    || isset($_SERVER['HTTP_FORWARDED']) || isset($_SERVER['HTTP_X_FORWARDED_HOST'])
    || isset($_SERVER['HTTP_X_FORWARDED_FOR']) || isset($_SERVER['HTTP_X_FORWARDED_PROTO'])) {
    http_response_code(404);
    return;
}

$path = $_SERVER['REQUEST_URI'] ?? '';

if (! in_array($path, ['/', '/scalar.js', HEALTH_PATH], true)) {
    http_response_code(404);
    return;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    return;
}

if ($path === '/scalar.js') {
    foreach (['web/node_modules', 'docker/dev-data/node_modules'] as $directory) {
        $asset = dirname(__DIR__, 2).'/'.$directory.'/@scalar/api-reference/dist/browser/standalone.js';
        if (is_readable($asset)) {
            header('Content-Type: text/javascript; charset=utf-8');
            readfile($asset);
            return;
        }
    }
    http_response_code(503);
    echo 'Install the web development dependencies to open Scalar.';
    return;
}

if ($path === HEALTH_PATH) {
    header('Content-Type: application/json');
    $origin = getenv('SCALAR_SANDBOX_API_ORIGIN') ?: 'https://starter.localhost:19014';
    if (! preg_match('~\Ahttps?://(?:127\.0\.0\.1|starter\.localhost):[1-9][0-9]{0,4}\z~', $origin)) {
        http_response_code(503);
        echo '{"message":"Configure an explicit local API origin."}';
        return;
    }

    // The host cURL uses the OS trust store. Never forward browser headers to the API.
    $port = parse_url($origin, PHP_URL_PORT);
    $curl = proc_open([
        '/usr/bin/curl', '--disable', '--silent', '--fail', '--noproxy', '*',
        '--proto', '=http,https', '--connect-timeout', '2', '--max-time', '3',
        '--max-filesize', '4096', '--resolve', "starter.localhost:{$port}:127.0.0.1",
        '--header', 'Accept: application/json', $origin.HEALTH_PATH,
    ], [1 => ['pipe', 'w']], $pipes);
    $body = false;
    if (is_resource($curl)) {
        $body = stream_get_contents($pipes[1], 4096);
        fclose($pipes[1]);
        if (proc_close($curl) !== 0) {
            $body = false;
        }
    }
    if ($body === false || (json_decode($body, true)['data']['status'] ?? null) !== 'ok') {
        http_response_code(502);
        echo '{"message":"Local API did not return a healthy response."}';
        return;
    }
    echo '{"data":{"status":"ok"}}';
    return;
}

$nonce = base64_encode(random_bytes(18));
header("Content-Security-Policy: default-src 'none'; script-src 'nonce-{$nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="data:,">
    <title>Local API sandbox</title>
</head>
<body>
    <div id="reference"></div>
    <script nonce="<?= $nonce ?>" src="/scalar.js"></script>
    <script nonce="<?= $nonce ?>">
        Scalar.createApiReference('#reference', {
            content: {
                openapi: '3.1.0',
                info: { title: 'Local API sandbox', version: '1.0', description: 'Safe local checks against your running development API.' },
                servers: [{ url: location.origin }],
                paths: {
                    '/api/v1/health': {
                        get: {
                            summary: 'Health check',
                            operationId: 'healthCheck',
                            responses: { 200: { description: 'Local API is healthy' }, 502: { description: 'Local API did not return a healthy response' } },
                        },
                    },
                },
            },
            customFetch(input, options) {
                const request = new Request(input, options);
                if (request.url !== location.origin + '/api/v1/health' || request.method !== 'GET') {
                    return Promise.reject(new Error('Only the local health check is available.'));
                }
                return fetch(request.url, { credentials: 'omit', redirect: 'error', signal: request.signal });
            },
            agent: { disabled: true },
            telemetry: false,
            withDefaultFonts: false,
            hideClientButton: true,
            persistAuth: false,
            showDeveloperTools: 'never',
        });
    </script>
</body>
</html>

<?php

// PHP's loopback dev server only; production uses a scoped static fallback at the web server.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];
$public = $_SERVER['DOCUMENT_ROOT'];
$segment = (string) getenv('PORTAL_PREFIX');
$prefix = $segment === '' ? '' : '/'.$segment;
$documents = 'login|register|forgot-password|reset-password|accept-team-invitation|dashboard|users(?:/[1-9][0-9]*)?|roles|teams|access-requests|activity|audit-trail|settings|diagnostics|help|account';

if ($path === '/api' || (is_string($path) && str_starts_with($path, '/api/')) || $path === '/up' || $path === '/robots.txt' || $path === $prefix.'/manifest.webmanifest') {
    $api = dirname(__DIR__).'/api';
    // Keep fixture environment overrides available in the CLI HTTP SAPI.
    foreach (getenv() as $key => $value) {
        if (preg_match('/^(APP_|AUTH_|DB_|SESSION_|CACHE_|QUEUE_|MAIL_|LOG_|LARAVEL_|PORTAL_|ACCOUNT_|MEMBER_|TEAM_)/', $key) === 1) {
            $_ENV[$key] = $value;
        }
    }

    require $api.'/public/index.php';

    return true;
}

if ($method !== 'GET' && $method !== 'HEAD') {
    http_response_code(404);

    return true;
}

if ($path === '/' || ($prefix !== '' && ($path === $prefix || $path === $prefix.'/'))) {
    $lang = $_GET['lang'] ?? null;
    $query = in_array($lang, ['en', 'id'], true) ? '?lang='.$lang : '';
    header('Location: '.$prefix.'/login'.$query, true, 302);

    return true;
}

$portalMetadata = [
    $prefix.'/sw.js' => ['sw.js', 'application/javascript'],
    $prefix.'/offline.html' => ['offline.html', 'text/html; charset=UTF-8'],
];
if (is_string($path) && isset($portalMetadata[$path])) {
    [$filename, $contentType] = $portalMetadata[$path];
    $asset = $public.'/portal-assets/'.$filename;
    if (!is_file($asset) || !is_readable($asset)) {
        http_response_code(404);

        return true;
    }

    header('Content-Type: '.$contentType);
    if ($filename === 'offline.html') {
        header('Cache-Control: no-store');
        header("Content-Security-Policy: default-src 'none'; script-src 'sha256-orVLP1U0khiWFGq2MIKQmwDr3F8H8V0NF9GxPw9wWzg=' 'sha256-edI4InSzyJusCP3cJBURf8bDvtntzYmkdDoMz8uemCA='; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        header('Referrer-Policy: no-referrer');
        header('X-Frame-Options: DENY');
        header('X-Content-Type-Options: nosniff');
        header('X-Robots-Tag: noindex, nofollow, nosnippet, noimageindex');
    } else {
        header('Cache-Control: no-cache');
    }
    if ($method === 'GET') {
        readfile($asset);
    }

    return true;
}

if (is_string($path) && preg_match('~\A/portal-assets/icons/icon-(?:192|512)\.png\z~D', $path) === 1
    && is_file($public.$path)) {
    return false;
}

if (is_string($path) && preg_match('~\A/portal-assets/assets/[a-zA-Z0-9._-]+\.(?:js|mjs|css|json|svg|png|jpe?g|webp|avif|gif|woff2?|ttf)\z~D', $path) === 1
    && is_file($public.$path)) {
    return false;
}

// Keep document eligibility consistent with the frontend's positive safe integer IDs.
$numericUserDetail = is_string($path) && preg_match(
    '~\A'.preg_quote($prefix, '~').'/users/([1-9][0-9]*)/?\z~D', $path, $detail,
);
$userIdOutsideRange = $numericUserDetail
    && (strlen($detail[1]) > 16 || (strlen($detail[1]) === 16 && strcmp($detail[1], '9007199254740991') > 0));
if (!is_string($path) || $userIdOutsideRange
    || !preg_match('~\A'.preg_quote($prefix, '~').'/(?:'.$documents.')/?\z~D', $path)) {
    http_response_code(404);

    // Cold document navigation can render the error view without changing the status.
    if (!is_string($path) || $path === '/portal-assets' || str_starts_with($path, '/portal-assets/')
        || stripos($_SERVER['HTTP_ACCEPT'] ?? '', 'text/html') === false) {
        return true;
    }
}

$entry = $public.'/portal-assets/index.html';
header('Cache-Control: private, no-store');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow, nosnippet, noimageindex');
if (!is_file($entry) || !is_readable($entry)) {
    http_response_code(503);

    return true;
}

if (getenv('CROSS_APP_FIXTURE_PASSWORD') !== false) {
    // Browser QA never loads external fonts; standalone development mirrors normal hosting.
    header("Content-Security-Policy: style-src 'self' 'unsafe-inline'; font-src 'self'");
}
header('Content-Type: text/html; charset=UTF-8');
if ($method === 'GET') {
    readfile($entry);
}

return true;

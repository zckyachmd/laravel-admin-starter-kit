<?php

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (is_string($path) && preg_match('~^/portal-assets/assets/[a-zA-Z0-9._-]+$~D', $path) === 1
    && is_file($_SERVER['DOCUMENT_ROOT'].$path)) {
    return false;
}

// Keep environment overrides available in the built-in HTTP SAPI.
foreach (getenv() as $key => $value) {
    if (preg_match('/^(APP_|AUTH_|DB_|SESSION_|CACHE_|QUEUE_|MAIL_|LOG_|LARAVEL_|PORTAL_|ACCOUNT_|MEMBER_)/', $key) === 1) {
        $_ENV[$key] = $value;
    }
}

// Do not fetch third-party fonts in the disposable browser suite.
header("Content-Security-Policy: style-src 'self' 'unsafe-inline'; font-src 'self'");
$api = getenv('CROSS_APP_ROOT').'/api';
define('LARAVEL_START', microtime(true));
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$app->usePublicPath($_SERVER['DOCUMENT_ROOT']);
$app->handleRequest(Illuminate\Http\Request::capture());

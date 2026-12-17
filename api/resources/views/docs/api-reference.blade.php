<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <link rel="icon" href="data:,">
    <title>API Reference</title>
    <style>
        .docs-tools { padding: .65rem 1rem; border-bottom: 1px solid GrayText; color-scheme: light dark; background: Canvas; color: CanvasText; font: .875rem/1.4 system-ui, sans-serif; }
        .docs-tools a { color: LinkText; text-underline-offset: .2em; }
    </style>
</head>
<body>
    <nav class="docs-tools" aria-label="Local documentation tools">
        <a href="/api/v1/health" target="_blank" rel="noopener noreferrer">Run health check (GET, new tab)</a>
        &middot; <a href="/api/docs/openapi.yaml">OpenAPI YAML</a>
    </nav>
    <noscript>JavaScript is required to browse the API reference. <a href="/api/docs/openapi.yaml">OpenAPI YAML</a></noscript>
    <div id="reference"></div>
    <script nonce="{{ $nonce }}" src="/api/docs/scalar.js"></script>
    <script nonce="{{ $nonce }}">
        Scalar.createApiReference('#reference', {
            content: {{ Illuminate\Support\Js::from($contract) }},
            agent: { disabled: true },
            telemetry: false,
            withDefaultFonts: false,
            hideClientButton: true,
            hideTestRequestButton: true,
            persistAuth: false,
            showDeveloperTools: 'never',
        });
    </script>
</body>
</html>
